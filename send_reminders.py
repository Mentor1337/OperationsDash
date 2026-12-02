"""
Due-date reminders for projects, milestones, and plant issues.

Run once a day (systemd timer / cron). Messages are POSTed to a Power Automate
HTTP flow, which sends the email (payload: to, subject, html).

1. Individual reminders - one bundled message per person, only on days when
   one of their items hits a trigger (each sent at most once per item, per
   person, per due date):
       due_7d      due in 2-7 days
       due_1d      due tomorrow or today
       overdue_N   overdue week N+1 (N = 0..3), i.e. weekly for 4 weeks
   After 4 weeks overdue, individual reminders stop.

2. Escalation - every Monday, dashboard admins get one summary of every item
   more than 4 weeks overdue, grouped by person. Items stay on it until they
   are completed/closed or rescheduled.

Runs on weekdays only; triggers that land on a weekend go out Monday.
Changing a due date re-arms reminders; completing/closing an item stops them.

Recipients:
    project   -> project owner
    milestone -> milestone assignees (falls back to project owner)
    issue     -> issue assignees

Usage:
    python send_reminders.py                    # normal daily run
    python send_reminders.py --dry-run          # print what would be sent, record nothing
    python send_reminders.py --today 2026-12-14 --dry-run   # simulate a date
    python send_reminders.py --escalate         # send the escalation summary even if not Monday

Environment:
    REMINDERS_FLOW_URL  Power Automate HTTP trigger URL (falls back to POWER_AUTOMATE_URL)
    APP_BASE_URL        Optional dashboard URL included as a link in the email
"""
import argparse
import html
import logging
import os
import sys
from collections import defaultdict
from datetime import date, datetime

import requests

from app import (app, db, get_user_info, ADMIN_USERS, Project, Milestone,
                 PlantIssue, ReminderLog)

logging.basicConfig(level=logging.INFO, format='%(asctime)s %(levelname)s %(message)s')
log = logging.getLogger('reminders')

FLOW_URL = os.getenv('REMINDERS_FLOW_URL') or os.getenv('POWER_AUTOMATE_URL', '')
APP_BASE_URL = os.getenv('APP_BASE_URL', '').rstrip('/')

OVERDUE_REMINDER_WEEKS = 4          # individual weekly overdue reminders before escalation takes over
ESCALATION_WEEKDAY = 0              # Monday
DONE_PROJECT_STATUSES = {'Completed', 'Cancelled'}
DONE_ISSUE_STATUSES = {'Resolved', 'Closed'}
KIND_LABELS = {'project': 'Project', 'milestone': 'Milestone', 'issue': 'Plant Issue'}
FONT = 'font-family:Segoe UI,Arial,sans-serif;font-size:14px;'


# ---------------------------------------------------------------------------
# Data collection
# ---------------------------------------------------------------------------

def collect_open_items():
    """Return dicts for every open item with a due date."""
    items = []
    for p in Project.query.filter(Project.end_date.isnot(None)).all():
        if p.status in DONE_PROJECT_STATUSES:
            continue
        items.append(dict(type='project', id=p.id, name=p.name, project=None,
                          due=p.end_date, people=[p.owner] if p.owner else []))

    for m in Milestone.query.all():
        if m.status == 'completed' or m.actual_date:
            continue
        project = db.session.get(Project, m.project_id)
        if project and project.status in DONE_PROJECT_STATUSES:
            continue
        people = [a.engineer for a in m.assignments if a.engineer]
        if not people and project and project.owner:
            people = [project.owner]
        items.append(dict(type='milestone', id=m.id, name=m.name,
                          project=project.name if project else None,
                          due=m.planned_date, people=people))

    for i in PlantIssue.query.filter(PlantIssue.target_end_date.isnot(None)).all():
        if i.status in DONE_ISSUE_STATUSES or i.actual_end_date:
            continue
        items.append(dict(type='issue', id=i.id, name=i.title, project=None,
                          due=i.target_end_date,
                          people=[a.engineer for a in i.assignments if a.engineer]))

    for it in items:  # de-duplicate people, keep order
        it['people'] = list({e.id: e for e in it['people']}.values())
    return items


def trigger_for(due, today):
    """Individual-reminder trigger for an item, or None (not due yet, or past the escalation point)."""
    days_until = (due - today).days
    if days_until < 0:
        week = (-days_until - 1) // 7
        return f'overdue_{week}' if week < OVERDUE_REMINDER_WEEKS else None
    if days_until <= 1:
        return 'due_1d'
    if days_until <= 7:
        return 'due_7d'
    return None


def is_escalated(due, today):
    return (today - due).days > OVERDUE_REMINDER_WEEKS * 7


def item_row(it, today, **extra):
    row = {'type': it['type'], 'id': it['id'], 'name': it['name'], 'project': it['project'],
           'dueDate': it['due'].isoformat(), 'daysUntilDue': (it['due'] - today).days}
    row.update(extra)
    return row


# ---------------------------------------------------------------------------
# Email helpers
# ---------------------------------------------------------------------------

_email_cache = {}


def email_for_username(username):
    if not username:
        return None
    if username not in _email_cache:
        try:
            info = get_user_info(username) or {}
        except Exception as e:  # LDAP outage shouldn't kill the whole run
            log.warning('Email lookup failed for %s: %s', username, e)
            info = {}
        _email_cache[username] = info.get('mail') or None
    return _email_cache[username]


def describe_due(days):
    if days < -1:
        return f'{-days} days overdue'
    if days == -1:
        return '1 day overdue'
    if days == 0:
        return 'Due today'
    if days == 1:
        return 'Due tomorrow'
    return f'Due in {days} days'


def item_cell(r):
    text = html.escape(r['name'])
    if r['project']:
        text += f' <span style="color:#6b7280;">({html.escape(r["project"])})</span>'
    return text


def footer_link(action_text):
    if APP_BASE_URL:
        return (f'<p><a href="{html.escape(APP_BASE_URL)}">Open the Operations Dashboard</a> '
                f'{action_text}</p>')
    return f'<p>Use the Operations Dashboard {action_text}</p>'


def render_reminder_html(name, items):
    sections = [
        ('Overdue', [i for i in items if i['daysUntilDue'] < 0], '#b91c1c'),
        ('Due today / tomorrow', [i for i in items if 0 <= i['daysUntilDue'] <= 1], '#b45309'),
        ('Due this week', [i for i in items if i['daysUntilDue'] > 1], '#1d4ed8'),
    ]
    parts = [f'<div style="{FONT}">', f'<p>Hi {html.escape(name)},</p>',
             '<p>The following Operations Dashboard items assigned to you need attention:</p>']
    for title, rows, color in sections:
        if not rows:
            continue
        rows.sort(key=lambda r: r['dueDate'])
        parts.append(f'<h3 style="color:{color};margin-bottom:4px;">{title}</h3>')
        parts.append(f'<table cellpadding="6" style="border-collapse:collapse;{FONT}">')
        parts.append('<tr style="background:#f3f4f6;text-align:left;"><th>Type</th><th>Item</th><th>Due</th><th>Status</th></tr>')
        for r in rows:
            parts.append(f'<tr style="border-top:1px solid #e5e7eb;"><td>{KIND_LABELS[r["type"]]}</td>'
                         f'<td>{item_cell(r)}</td><td>{r["dueDate"]}</td>'
                         f'<td style="color:{color};">{describe_due(r["daysUntilDue"])}</td></tr>')
        parts.append('</table>')
    parts.append(footer_link('to update dates or mark items complete.'))
    parts.append(f'<p style="color:#6b7280;font-size:12px;">You get this only when an item is a week out, '
                 f'a day out, or overdue (weekly for {OVERDUE_REMINDER_WEEKS} weeks). Items overdue longer '
                 f'than that are escalated to the dashboard admins.</p></div>')
    return '\n'.join(parts)


def render_escalation_html(groups):
    total = sum(len(rows) for rows in groups.values())
    parts = [f'<div style="{FONT}">',
             f'<p>{total} Operations Dashboard item(s) are more than {OVERDUE_REMINDER_WEEKS} weeks overdue. '
             'Their owners have already received the individual reminders shown below.</p>']
    for person in sorted(groups, key=lambda p: (p == 'Unassigned', p)):
        rows = sorted(groups[person], key=lambda r: r['dueDate'])
        parts.append(f'<h3 style="margin-bottom:4px;">{html.escape(person)} ({len(rows)})</h3>')
        parts.append(f'<table cellpadding="6" style="border-collapse:collapse;{FONT}">')
        parts.append('<tr style="background:#f3f4f6;text-align:left;"><th>Type</th><th>Item</th>'
                     '<th>Due</th><th>Overdue</th><th>Reminders sent</th></tr>')
        for r in rows:
            parts.append(f'<tr style="border-top:1px solid #e5e7eb;"><td>{KIND_LABELS[r["type"]]}</td>'
                         f'<td>{item_cell(r)}</td><td>{r["dueDate"]}</td>'
                         f'<td style="color:#b91c1c;">{-r["daysUntilDue"]} days</td>'
                         f'<td>{r["remindersSent"]}</td></tr>')
        parts.append('</table>')
    parts.append(footer_link('to follow up, reschedule, or close these items.'))
    parts.append('<p style="color:#6b7280;font-size:12px;">Sent weekly to Operations Dashboard admins.</p></div>')
    return '\n'.join(parts)


def reminder_subject(items):
    overdue = sum(1 for i in items if i['daysUntilDue'] < 0)
    upcoming = len(items) - overdue
    bits = ([f'{overdue} overdue'] if overdue else []) + ([f'{upcoming} coming due'] if upcoming else [])
    return 'Operations Dashboard reminder: ' + ', '.join(bits)


# ---------------------------------------------------------------------------
# Sending
# ---------------------------------------------------------------------------

def post(payload, dry_run):
    """Send a payload to the flow. Returns True on success."""
    if dry_run:
        return True
    try:
        requests.post(FLOW_URL, json=payload, timeout=30).raise_for_status()
        return True
    except requests.RequestException as e:
        log.error('Send to %s failed: %s', payload['to'], e)
        return False


def send_individual_reminders(open_items, sent_keys, today, dry_run):
    digests = defaultdict(list)       # engineer -> rows
    engineers = {}
    for it in open_items:
        trig = trigger_for(it['due'], today)
        if not trig:
            continue
        for eng in it['people']:
            if (it['type'], it['id'], eng.id, it['due'], trig) in sent_keys:
                continue
            engineers[eng.id] = eng
            digests[eng.id].append(item_row(it, today, trigger=trig))

    sent = failed = skipped = 0
    for eng_id, rows in digests.items():
        eng = engineers[eng_id]
        email = email_for_username(eng.username)
        if not email:
            log.warning('No email for %s (username=%r); skipping %d item(s)', eng.name, eng.username, len(rows))
            skipped += 1
            continue
        payload = {'type': 'due_date_reminder', 'to': email, 'recipientName': eng.name,
                   'subject': reminder_subject(rows), 'html': render_reminder_html(eng.name, rows),
                   'items': rows}
        if dry_run:
            print(f'\n=== REMINDER -> {eng.name} <{email}>: {payload["subject"]}')
            for r in sorted(rows, key=lambda r: r['dueDate']):
                proj = f' ({r["project"]})' if r['project'] else ''
                print(f'  [{r["trigger"]:>9}] {r["type"]:<9} {r["name"]}{proj} - {describe_due(r["daysUntilDue"])}')
        if not post(payload, dry_run):
            failed += 1
            continue   # not recorded, so it retries on the next run
        if not dry_run:
            for r in rows:
                db.session.add(ReminderLog(item_type=r['type'], item_id=r['id'], engineer_id=eng.id,
                                           due_date=date.fromisoformat(r['dueDate']), trigger=r['trigger']))
            db.session.commit()
        sent += 1
    log.info('Individual reminders: %d sent, %d failed, %d skipped (no email)', sent, failed, skipped)
    return failed


def send_escalation(open_items, all_logs, today, dry_run, force):
    if not force and today.weekday() != ESCALATION_WEEKDAY:
        return 0
    if not force and any(l.item_type == 'escalation' and l.due_date == today for l in all_logs):
        log.info('Escalation summary already sent today')
        return 0

    reminder_counts = defaultdict(int)   # (type, id, due) -> reminders sent
    for l in all_logs:
        if l.item_type != 'escalation':
            reminder_counts[(l.item_type, l.item_id, l.due_date)] += 1

    groups = defaultdict(list)
    for it in open_items:
        if not is_escalated(it['due'], today):
            continue
        row = item_row(it, today, remindersSent=reminder_counts[(it['type'], it['id'], it['due'])])
        for name in ([e.name for e in it['people']] or ['Unassigned']):
            groups[name].append(row)

    if not groups:
        log.info('Escalation: nothing more than %d weeks overdue', OVERDUE_REMINDER_WEEKS)
        return 0

    total = len({(r['type'], r['id']) for rows in groups.values() for r in rows})
    subject = f'Operations Dashboard: {total} item(s) more than {OVERDUE_REMINDER_WEEKS} weeks overdue'
    body = render_escalation_html(groups)
    admins = [u for u in ADMIN_USERS if u != 'admin']   # 'admin' is the local-dev fallback account

    if dry_run:
        print(f'\n=== ESCALATION -> admins {admins}: {subject}')
        for person in sorted(groups):
            print(f'  {person}: {len(groups[person])} item(s)')

    sent = failed = 0
    for username in admins:
        email = email_for_username(username)
        if not email:
            log.warning('No email for admin %s; skipping escalation', username)
            continue
        payload = {'type': 'overdue_escalation', 'to': email, 'recipientName': username,
                   'subject': subject, 'html': body}
        if post(payload, dry_run):
            sent += 1
        else:
            failed += 1

    if sent and not dry_run:
        db.session.add(ReminderLog(item_type='escalation', item_id=0, engineer_id=None,
                                   due_date=today, trigger='weekly'))
        db.session.commit()
    log.info('Escalation summary: %d item(s), sent to %d admin(s), %d failed', total, sent, failed)
    return failed


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--dry-run', action='store_true', help='Print messages; do not send or record')
    parser.add_argument('--today', help='Override today (YYYY-MM-DD) for testing')
    parser.add_argument('--escalate', action='store_true', help='Send the escalation summary even if not Monday')
    parser.add_argument('--test-email', metavar='ADDRESS',
                        help='Send one sample email to ADDRESS through the flow and exit (no database access)')
    args = parser.parse_args()

    if args.test_email:
        if not FLOW_URL:
            print('REMINDERS_FLOW_URL is not set. Add it to the .env file in the project folder.')
            return 1
        payload = {'type': 'test', 'to': args.test_email, 'recipientName': 'Test',
                   'subject': 'Operations Dashboard reminder flow test',
                   'html': f'<div style="{FONT}"><p><b>It works.</b> The reminder flow is delivering '
                           'formatted email.</p><p style="color:#b91c1c;">This line should be red.</p></div>'}
        try:
            resp = requests.post(FLOW_URL, json=payload, timeout=30)
        except requests.RequestException as e:
            print(f'Could not reach the flow: {e}')
            return 1
        print(f'Flow responded with HTTP {resp.status_code}.')
        if resp.ok:
            print(f'Success - check {args.test_email} for the test email (may take a minute).')
            return 0
        print(f'Failed. Response: {resp.text[:500]}')
        return 1

    today = datetime.strptime(args.today, '%Y-%m-%d').date() if args.today else date.today()

    # Weekdays only. Triggers are date ranges, so anything that came due over
    # the weekend is picked up by Monday's run.
    if today.weekday() >= 5:
        log.info('%s is a weekend; no reminders sent', today)
        return 0

    if not FLOW_URL and not args.dry_run:
        log.error('REMINDERS_FLOW_URL / POWER_AUTOMATE_URL not set; use --dry-run or configure .env')
        return 1

    with app.app_context():
        db.create_all()   # creates reminder_log if missing; never alters existing tables
        open_items = collect_open_items()
        all_logs = ReminderLog.query.all()
        sent_keys = {(l.item_type, l.item_id, l.engineer_id, l.due_date, l.trigger) for l in all_logs}

        failed = send_individual_reminders(open_items, sent_keys, today, args.dry_run)
        failed += send_escalation(open_items, all_logs, today, args.dry_run, args.escalate)
        return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
