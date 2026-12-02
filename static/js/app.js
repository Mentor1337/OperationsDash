// Operations Dashboard - Frontend JavaScript - MULTISELECT VERSION
console.log('MULTISELECT VERSION LOADED');
// API Base URL
const API = '';

// Auth state
let authState = {
    authenticated: false,
    username: null,
    isAdmin: false,
    engineerId: null,
    engineerName: null
};

// State
let projects = [];
let engineers = [];
let currentTab = 'projects';
let currentProject = null;
let searchQuery = '';
// Multi-select filter arrays (empty = show all)
let statusFilters = [];
let ownerFilters = [];
let priorityFilters = [];
let locationFilters = [];
let expandedProjects = new Set();
let editingMilestoneId = null;

// Parking Lot state
let parkingLotItems = [];
let currentParkingLotItem = null;

// Plant Issues state
let plantIssues = [];
let issueSearchQuery = '';
// Multi-select filter arrays for Issues (empty = show all)
let issueStatusFilters = [];
let issueSeverityFilters = [];
let issueLocationFilters = [];
let issueCategoryFilters = [];
let expandedIssues = new Set();
let currentIssue = null;

// Date range selectors
let ganttDateRange = String(new Date().getFullYear());
let ganttCustomStart = '';
let ganttCustomEnd = '';
let milestoneDateRange = String(new Date().getFullYear());
let milestoneCustomStart = '';
let milestoneCustomEnd = '';
let resourceDateRange = String(new Date().getFullYear());
let resourceCustomStart = '';
let resourceCustomEnd = '';
let capacityCustomStart = '';
let capacityCustomEnd = '';
let showMilestones = true;

// Chart instances for cleanup
let ganttChartInstance = null;
let capacityChartInstance = null;
let milestoneCumulativeChartInstance = null;
let capacityTrendChartInstance = null;

// ============================================================================
// Multi-Select Filter Component
// ============================================================================

function createMultiSelectFilter(id, label, options, selectedValues, onChangeHandler) {
    const selectedCount = selectedValues.length;
    const displayLabel = selectedCount > 0 ? `${label} (${selectedCount})` : label;

    return `
        <div class="relative multi-select-container" id="${id}-container">
            <button type="button"
                class="w-full px-3 py-2 border ${selectedCount > 0 ? 'border-blue-500 bg-blue-50' : 'border-gray-300'} rounded-lg text-left flex justify-between items-center hover:border-gray-400"
                onclick="toggleMultiSelectDropdown('${id}')">
                <span class="${selectedCount > 0 ? 'text-blue-700' : 'text-gray-700'}">${displayLabel}</span>
                <svg class="w-4 h-4 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path>
                </svg>
            </button>
            <div id="${id}-dropdown" class="hidden absolute z-50 mt-1 w-full bg-white border border-gray-300 rounded-lg shadow-lg max-h-60 overflow-y-auto">
                <div class="sticky top-0 bg-white border-b border-gray-200 px-3 py-2 flex justify-between">
                    <button type="button" class="text-sm text-blue-600 hover:text-blue-800" onclick="selectAllMultiFilter('${id}', '${onChangeHandler}', ${JSON.stringify(options).replace(/"/g, '&quot;')})">Select All</button>
                    <button type="button" class="text-sm text-blue-600 hover:text-blue-800" onclick="deselectAllMultiFilter('${id}', '${onChangeHandler}')">Deselect All</button>
                </div>
                <div class="py-1">
                    ${options.map(opt => `
                        <label class="flex items-center px-3 py-1.5 hover:bg-gray-100 cursor-pointer">
                            <input type="checkbox"
                                class="mr-2 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                                value="${opt}"
                                ${selectedValues.includes(opt) ? 'checked' : ''}
                                onchange="${onChangeHandler}('${opt}', this.checked)">
                            <span class="text-sm text-gray-700">${opt}</span>
                        </label>
                    `).join('')}
                </div>
            </div>
        </div>
    `;
}

function toggleMultiSelectDropdown(id) {
    const dropdown = document.getElementById(`${id}-dropdown`);
    const allDropdowns = document.querySelectorAll('.multi-select-container [id$="-dropdown"]');

    // Close all other dropdowns
    allDropdowns.forEach(d => {
        if (d.id !== `${id}-dropdown`) {
            d.classList.add('hidden');
        }
    });

    // Toggle the clicked dropdown
    dropdown.classList.toggle('hidden');
}

function selectAllMultiFilter(id, handlerName, options) {
    const handler = window[handlerName];
    options.forEach(opt => handler(opt, true));
}

function deselectAllMultiFilter(id, handlerName) {
    const handler = window[handlerName];
    // Get the current filter array and clear it by calling handler with false for each
    const dropdown = document.getElementById(`${id}-dropdown`);
    const checkboxes = dropdown.querySelectorAll('input[type="checkbox"]:checked');
    checkboxes.forEach(cb => handler(cb.value, false));
}

// Close multi-select dropdowns when clicking outside
document.addEventListener('click', (e) => {
    if (!e.target.closest('.multi-select-container')) {
        document.querySelectorAll('.multi-select-container [id$="-dropdown"]').forEach(d => {
            d.classList.add('hidden');
        });
    }
});

// ============================================================================
// Initialization
// ============================================================================

document.addEventListener('DOMContentLoaded', () => {
    loadData();
    checkJiraConfig();
    checkAuthStatus();
    checkMaintenanceMessage();
    // Poll for maintenance messages every 30 seconds
    setInterval(checkMaintenanceMessage, 30000);
    document.getElementById('new-expense-date').value = new Date().toISOString().split('T')[0];
    
    // Close hamburger menu when clicking outside
    document.addEventListener('click', (e) => {
        const menu = document.getElementById('user-menu');
        const btn = document.getElementById('hamburger-btn');
        if (menu && !menu.contains(e.target) && !btn.contains(e.target)) {
            menu.classList.add('hidden');
        }
    });
});

async function loadData() {
    try {
        [projects, engineers, plantIssues, parkingLotItems] = await Promise.all([
            fetch(`${API}/api/projects`).then(r => r.json()),
            fetch(`${API}/api/engineers`).then(r => r.json()),
            fetch(`${API}/api/plant-issues`).then(r => r.json()),
            fetch(`${API}/api/parking-lot`).then(r => r.json())
        ]);
        renderCurrentTab();
        populateOwnerDropdowns();
    } catch (err) {
        showToast('Failed to load data', 'error');
        console.error(err);
    }
}

// ============================================================================
// Tab Management
// ============================================================================

function setTab(tab) {
    currentTab = tab;
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.classList.remove('text-blue-600', 'border-b-2', 'border-blue-600');
        btn.classList.add('text-gray-600');
    });
    document.getElementById(`tab-${tab}`).classList.add('text-blue-600', 'border-b-2', 'border-blue-600');
    document.getElementById(`tab-${tab}`).classList.remove('text-gray-600');
    
    document.querySelectorAll('.tab-content').forEach(c => c.classList.add('hidden'));
    document.getElementById(`content-${tab}`).classList.remove('hidden');
    
    renderCurrentTab();
}

function renderCurrentTab() {
    switch(currentTab) {
        case 'projects': renderProjects(); break;
        case 'roadmap': renderRoadmap(); break;
        case 'milestones': renderMilestones(); break;
        case 'resources': renderResources(); break;
        case 'budget': renderBudget(); break;
        case 'issues': renderIssues(); break;
        case 'parking-lot': renderParkingLot(); break;
        case 'kpis': renderKPIs(); break;
    }
}

// ============================================================================
// Projects Tab
// ============================================================================

function renderProjects() {
    const container = document.getElementById('content-projects');
    const uniqueOwners = engineers.map(e => e.name).filter(Boolean);
    const locations = ['Module Line', 'Pack Line', 'Line Agnostic'];
    const priorities = ['Critical', 'High', 'Medium', 'Low'];
    const statuses = ['On Track', 'At Risk', 'Behind', 'Planned', 'Completed', 'Cancelled'];
    const hasActiveFilters = ownerFilters.length > 0 || priorityFilters.length > 0 ||
                             statusFilters.length > 0 || locationFilters.length > 0;
    const filtered = getFilteredProjects();

    container.innerHTML = `
        <div class="flex justify-between items-center mb-4">
            <h2 class="text-2xl font-bold text-gray-800">Active Projects</h2>
            ${canCreateProject() ? `<button onclick="openProjectModal()" class="flex items-center space-x-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4"></path></svg>
                <span>Add Project</span>
            </button>` : ''}
        </div>

        <!-- Filters -->
        <div class="bg-white rounded-lg shadow-md p-4 mb-4">
            <div class="flex items-center space-x-4 mb-4">
                <svg class="w-5 h-5 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z"></path></svg>
                <span class="font-medium text-gray-700">Filters:</span>
                ${hasActiveFilters ? `<button onclick="clearFilters()" class="text-sm text-blue-600 hover:text-blue-700">Clear Filters</button>` : ''}
                <span class="text-sm text-gray-600" id="projects-filter-count">Showing ${filtered.length} of ${projects.length} projects</span>
            </div>
            <div class="grid grid-cols-5 gap-4">
                <div class="flex-1 relative">
                    <input type="text" id="project-search" placeholder="Search projects..."
                        class="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                        value="${searchQuery}" oninput="handleSearch(this.value)">
                    <svg class="w-5 h-5 absolute left-3 top-2.5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path>
                    </svg>
                </div>
                ${createMultiSelectFilter('project-location', 'All Locations', locations, locationFilters, 'handleLocationFilterChange')}
                ${createMultiSelectFilter('project-owner', 'All Owners', uniqueOwners, ownerFilters, 'handleOwnerFilterChange')}
                ${createMultiSelectFilter('project-priority', 'All Priorities', priorities, priorityFilters, 'handlePriorityFilterChange')}
                ${createMultiSelectFilter('project-status', 'All Statuses', statuses, statusFilters, 'handleStatusFilterChange')}
            </div>
        </div>

        <div class="space-y-4" id="projects-list"></div>
    `;
    
    const list = document.getElementById('projects-list');
    if (filtered.length === 0) {
        list.innerHTML = '<p class="text-gray-500 text-center py-8">No projects match your filters</p>';
    } else {
        filtered.forEach(p => {
            list.innerHTML += createProjectCard(p);
        });
    }
}

function getFilteredProjects() {
    return projects.filter(p => {
        const matchesSearch = searchQuery === '' ||
            p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
            p.owner.toLowerCase().includes(searchQuery.toLowerCase()) ||
            (p.notes && p.notes.toLowerCase().includes(searchQuery.toLowerCase()));

        // Handle owner filter with multi-select (includes milestone assignments)
        let matchesOwner;
        if (ownerFilters.length === 0) {
            matchesOwner = true;
        } else {
            const isAssignedToMilestone = (p.milestones || []).some(m =>
                (m.assignments || []).some(a => ownerFilters.includes(a.engineer))
            );
            matchesOwner = ownerFilters.includes(p.owner) || isAssignedToMilestone;
        }

        // Handle multi-select filters (empty array = show all, OR logic within filter)
        const matchesPriority = priorityFilters.length === 0 || priorityFilters.includes(p.priority);
        const matchesStatus = statusFilters.length === 0 || statusFilters.includes(p.status);
        const matchesLocation = locationFilters.length === 0 || locationFilters.includes(p.location);

        return matchesSearch && matchesOwner && matchesPriority && matchesStatus && matchesLocation;
    });
}

function handleSearch(value) {
    searchQuery = value;
    updateProjectList();
}

function handleOwnerFilterChange(value, isChecked) {
    if (isChecked) {
        if (!ownerFilters.includes(value)) {
            ownerFilters.push(value);
        }
    } else {
        ownerFilters = ownerFilters.filter(v => v !== value);
    }
    updateProjectList();
}

function handlePriorityFilterChange(value, isChecked) {
    if (isChecked) {
        if (!priorityFilters.includes(value)) {
            priorityFilters.push(value);
        }
    } else {
        priorityFilters = priorityFilters.filter(v => v !== value);
    }
    updateProjectList();
}

function handleStatusFilterChange(value, isChecked) {
    if (isChecked) {
        if (!statusFilters.includes(value)) {
            statusFilters.push(value);
        }
    } else {
        statusFilters = statusFilters.filter(v => v !== value);
    }
    updateProjectList();
}

function handleLocationFilterChange(value, isChecked) {
    if (isChecked) {
        if (!locationFilters.includes(value)) {
            locationFilters.push(value);
        }
    } else {
        locationFilters = locationFilters.filter(v => v !== value);
    }
    updateProjectList();
}

function updateProjectList() {
    // Re-render to update filter UI state and project list
    renderProjects();
}

function clearFilters() {
    searchQuery = '';
    ownerFilters = [];
    priorityFilters = [];
    statusFilters = [];
    locationFilters = [];
    renderProjects();
}

// Roadmap-specific filter handlers (update state and re-render roadmap)
function handleRoadmapLocationFilterChange(value, isChecked) {
    if (isChecked) {
        if (!locationFilters.includes(value)) locationFilters.push(value);
    } else {
        locationFilters = locationFilters.filter(v => v !== value);
    }
    renderRoadmap();
}

function handleRoadmapOwnerFilterChange(value, isChecked) {
    if (isChecked) {
        if (!ownerFilters.includes(value)) ownerFilters.push(value);
    } else {
        ownerFilters = ownerFilters.filter(v => v !== value);
    }
    renderRoadmap();
}

function handleRoadmapPriorityFilterChange(value, isChecked) {
    if (isChecked) {
        if (!priorityFilters.includes(value)) priorityFilters.push(value);
    } else {
        priorityFilters = priorityFilters.filter(v => v !== value);
    }
    renderRoadmap();
}

function handleRoadmapStatusFilterChange(value, isChecked) {
    if (isChecked) {
        if (!statusFilters.includes(value)) statusFilters.push(value);
    } else {
        statusFilters = statusFilters.filter(v => v !== value);
    }
    renderRoadmap();
}

function toggleProject(id) {
    if (expandedProjects.has(id)) {
        expandedProjects.delete(id);
    } else {
        expandedProjects.add(id);
    }
    renderProjects();
}

function createProjectCard(p) {
    const statusClass = getStatusClass(p.status);
    const budgetPct = p.budget > 0 ? Math.round((p.spent / p.budget) * 100) : 0;
    const isExpanded = expandedProjects.has(p.id);
    const isStalePlanned = p.status === 'Planned' && new Date(p.startDate) < new Date();
    const chevronIcon = isExpanded 
        ? `<svg class="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>`
        : `<svg class="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"></path></svg>`;
    
    // Build change history HTML if available
    let changeHistoryHtml = '';
    if (p.changeHistory && p.changeHistory.length > 0) {
        const sortedChanges = [...p.changeHistory].sort((a, b) => new Date(b.changedAt) - new Date(a.changedAt));
        changeHistoryHtml = `
            <div class="mt-3">
                <h4 class="font-medium text-gray-700 mb-2">Change History:</h4>
                <div class="space-y-1 max-h-32 overflow-y-auto">
                    ${sortedChanges.map(change => `
                        <div class="text-xs bg-yellow-50 border border-yellow-200 rounded p-2">
                            <div class="flex justify-between items-start">
                                <span class="font-medium text-gray-700">${change.field} changed:</span>
                                <span class="text-gray-500">${new Date(change.changedAt).toLocaleDateString()}</span>
                            </div>
                            <div class="mt-1 text-gray-600">
                                <span class="line-through">${change.oldValue}</span>
                                <span class="mx-1">→</span>
                                <span class="font-medium text-gray-800">${change.newValue}</span>
                            </div>
                            ${change.changedBy ? `<div class="text-gray-500 mt-1">by ${change.changedBy}</div>` : ''}
                        </div>
                    `).join('')}
                </div>
            </div>
        `;
    }
    
    return `
        <div class="bg-white rounded-lg shadow-md border border-gray-200 project-card">
            <div class="p-4 cursor-pointer hover:bg-gray-50" onclick="toggleProject(${p.id})">
                <div class="flex justify-between items-start">
                    <div class="flex items-start space-x-3 flex-1">
                        ${chevronIcon}
                        <div class="flex-1">
                            <div class="flex items-center space-x-3">
                                <h3 class="text-lg font-semibold text-gray-800">${p.name}</h3>
                                <span class="px-3 py-1 rounded-full text-xs font-medium border ${statusClass}">${p.status}</span>
                                ${isStalePlanned ? `<span class="px-2 py-1 rounded text-xs font-medium bg-orange-100 text-orange-700 border border-orange-300" title="Start date has passed">⚠ Overdue Start</span>` : ''}
                                ${p.jiraKeys && p.jiraKeys.length > 0 ? p.jiraKeys.map(key => 
                                    `<button onclick="event.stopPropagation(); openJiraModal('${key}', '${p.name}')" class="px-2 py-1 bg-blue-50 text-blue-700 text-xs rounded border border-blue-200 hover:bg-blue-100 font-mono">${key}</button>`
                                ).join(' ') : ''}
                            </div>
                            <div class="mt-2 flex items-center space-x-4 text-sm text-gray-600">
                                <span class="flex items-center space-x-1">
                                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"></path></svg>
                                    <span>${p.owner}</span>
                                </span>
                                <span class="flex items-center space-x-1">
                                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"></path></svg>
                                    <span>${p.startDate} to ${p.endDate}</span>
                                </span>
                                <span class="font-medium ${getPriorityClass(p.priority)}">Priority: ${p.priority}</span>
                            </div>
                            <div class="mt-3">
                                <div class="flex justify-between text-sm text-gray-600 mb-1">
                                    <span>Progress</span><span>${p.progress}%</span>
                                </div>
                                <div class="w-full bg-gray-200 rounded-full h-2">
                                    <div class="bg-blue-600 h-2 rounded-full transition-all duration-300" style="width: ${p.progress}%"></div>
                                </div>
                            </div>
                        </div>
                    </div>
                    ${canEditProject(p) ? `<button onclick="event.stopPropagation(); openProjectModal(${p.id})" class="ml-4 p-2 text-gray-600 hover:bg-gray-100 rounded">
                        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"></path></svg>
                    </button>` : ''}
                </div>
            </div>
            ${isExpanded ? `
            <div class="px-4 pb-4 border-t border-gray-200 bg-gray-50">
                <div class="mt-4 space-y-3">
                    <div>
                        <h4 class="font-medium text-gray-700 mb-2">Budget & Spending:</h4>
                        <div class="bg-white rounded-lg p-3 border border-gray-200">
                            <div class="flex justify-between items-center mb-2">
                                <div>
                                    <p class="text-sm text-gray-600">Budget: <span class="font-semibold text-gray-800">$${p.budget.toLocaleString()}</span></p>
                                    <p class="text-sm text-gray-600">Spent: <span class="font-semibold text-gray-800">$${p.spent.toLocaleString()}</span></p>
                                    <p class="text-sm text-gray-600">Remaining: <span class="font-semibold ${p.budget - p.spent < 0 ? 'text-red-600' : 'text-green-600'}">$${(p.budget - p.spent).toLocaleString()}</span></p>
                                </div>
                                <div class="text-right">
                                    <p class="text-2xl font-bold text-gray-800">${budgetPct}%</p>
                                    <p class="text-xs text-gray-500">of budget</p>
                                </div>
                            </div>
                            <div class="w-full bg-gray-200 rounded-full h-2 mt-2">
                                <div class="${p.spent > p.budget * 1.1 ? 'bg-red-600' : p.spent > p.budget ? 'bg-yellow-500' : 'bg-green-600'} h-2 rounded-full transition-all duration-300" style="width: ${Math.min(budgetPct, 100)}%"></div>
                            </div>
                            ${canEditProject(p) ? `<button onclick="event.stopPropagation(); openExpenseModal(${p.id})" class="mt-2 w-full px-3 py-1 text-sm bg-blue-50 text-blue-700 rounded hover:bg-blue-100">Manage Expenses</button>` : ''}
                        </div>
                    </div>
                    ${p.notes ? `
                    <div>
                        <h4 class="font-medium text-gray-700 mb-2">Latest Update:</h4>
                        <p class="text-gray-600">${p.notes}</p>
                    </div>` : ''}
                    ${changeHistoryHtml}
                    <div>
                        <div class="flex justify-between items-center mb-2">
                            <h4 class="font-medium text-gray-700">Team Assignments:</h4>
                            ${canEditProject(p) ? `<button onclick="event.stopPropagation(); openTaskModal(${p.id})" class="text-sm text-blue-600 hover:text-blue-700">Manage Assignments</button>` : ''}
                        </div>
                        ${p.tasks.length > 0 ? `
                        <div class="space-y-1">
                            ${p.tasks.map(task => `
                                <div class="flex justify-between text-sm">
                                    <span class="text-gray-600">${task.engineer}</span>
                                    <span class="font-medium text-gray-800">${task.hoursPerWeek} hrs/week</span>
                                </div>
                            `).join('')}
                        </div>` : '<p class="text-sm text-gray-500 italic">No team members assigned yet</p>'}
                    </div>
                    <div>
                        <div class="flex justify-between items-center mb-2">
                            <h4 class="font-medium text-gray-700">Milestones:</h4>
                            ${canEditProject(p) ? `<button onclick="event.stopPropagation(); openMilestoneModal(${p.id})" class="text-sm text-blue-600 hover:text-blue-700">Manage Milestones</button>` : ''}
                        </div>
                        ${p.milestones.length > 0 ? `
                        <div class="space-y-1">
                            ${p.milestones.map(milestone => `
                                <div class="flex items-center space-x-2 text-sm">
                                    ${milestone.status === 'completed' ? '<svg class="w-4 h-4 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>' : milestone.status === 'at-risk' ? '<svg class="w-4 h-4 text-yellow-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"></path></svg>' : '<svg class="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>'}
                                    <span class="text-gray-700">${milestone.name}</span>
                                    <span class="text-gray-500">(${milestone.plannedDate})</span>
                                </div>
                            `).join('')}
                        </div>` : `
                        <button onclick="event.stopPropagation(); openMilestoneModal(${p.id})" class="w-full px-3 py-2 text-sm bg-gray-100 text-gray-700 rounded hover:bg-gray-200">Add Milestones</button>`}
                    </div>
                </div>
            </div>` : ''}
        </div>
    `;
}

function getStatusClass(status) {
    const classes = {
        'On Track': 'bg-green-100 text-green-800 border-green-300',
        'At Risk': 'bg-yellow-100 text-yellow-800 border-yellow-300',
        'Behind': 'bg-red-100 text-red-800 border-red-300',
        'Planned': 'bg-blue-100 text-blue-800 border-blue-300',
        'Completed': 'bg-purple-100 text-purple-800 border-purple-300',
        'Cancelled': 'bg-gray-100 text-gray-500 border-gray-300'
    };
    return classes[status] || 'bg-gray-100 text-gray-800 border-gray-300';
}

function getPriorityClass(priority) {
    const classes = {
        'Critical': 'text-red-600',
        'High': 'text-orange-600',
        'Medium': 'text-yellow-600',
        'Low': 'text-green-600'
    };
    return classes[priority] || 'text-gray-600';
}

// ============================================================================
// Project Modal
// ============================================================================

let tempYearlyBudgets = [];

function openProjectModal(id = null) {
    const modal = document.getElementById('modal-project');
    const title = document.getElementById('modal-project-title');
    const deleteBtn = document.getElementById('btn-delete-project');

    if (id) {
        const p = projects.find(x => x.id === id);
        title.textContent = 'Edit Project';
        deleteBtn.classList.remove('hidden');
        document.getElementById('project-id').value = p.id;
        document.getElementById('project-name').value = p.name;
        document.getElementById('project-owner').value = p.ownerId || '';
        document.getElementById('project-location').value = p.location || '';
        document.getElementById('project-priority').value = p.priority;
        document.getElementById('project-status').value = p.status;
        document.getElementById('project-progress').value = p.progress;
        document.getElementById('project-start-date').value = p.startDate || '';
        document.getElementById('project-end-date').value = p.endDate || '';
        document.getElementById('project-hours').value = p.estimatedHoursPerWeek;
        document.getElementById('project-budget').value = p.budget;
        document.getElementById('project-spent').value = p.spent;
        document.getElementById('project-notes').value = p.notes || '';
        // Load Jira issues for this project
        loadProjectJiraIssues(p.id);
        tempYearlyBudgets = p.yearlyBudgets ? [...p.yearlyBudgets] : [];
    } else {
        title.textContent = 'New Project';
        deleteBtn.classList.add('hidden');
        document.getElementById('form-project').reset();
        document.getElementById('project-id').value = '';
        const today = new Date().toISOString().split('T')[0];
        document.getElementById('project-start-date').value = today;
        // Clear Jira issues list for new project
        document.getElementById('project-jira-list').innerHTML = '';
        tempYearlyBudgets = [];
        // Pre-select current engineer as owner (backend will enforce this anyway)
        if (!authState.isAdmin && authState.engineerId) {
            document.getElementById('project-owner').value = authState.engineerId;
        }
    }

    updateYearlyBudgetUI();
    
    // Disable owner selector for non-admins
    const ownerSelect = document.getElementById('project-owner');
    if (ownerSelect) {
        ownerSelect.disabled = !authState.isAdmin;
        if (!authState.isAdmin) {
            ownerSelect.title = 'Only administrators can change project ownership';
        } else {
            ownerSelect.title = '';
        }
    }
    
    modal.classList.remove('hidden');
}

function updateYearlyBudgetUI() {
    const startDate = document.getElementById('project-start-date').value;
    const endDate = document.getElementById('project-end-date').value;
    const totalBudget = parseFloat(document.getElementById('project-budget').value) || 0;
    const section = document.getElementById('yearly-budget-section');
    const list = document.getElementById('yearly-budget-list');
    const warning = document.getElementById('yearly-budget-warning');

    if (!startDate || !endDate) {
        section.classList.add('hidden');
        return;
    }

    // Parse year directly from date string to avoid timezone issues
    const startYear = parseInt(startDate.split('-')[0]);
    const endYear = parseInt(endDate.split('-')[0]);

    if (startYear === endYear) {
        // Single year project - no need for yearly breakdown
        section.classList.add('hidden');
        tempYearlyBudgets = [{ year: startYear, amount: totalBudget }];
        return;
    }

    section.classList.remove('hidden');

    // Generate years
    const years = [];
    for (let y = startYear; y <= endYear; y++) {
        years.push(y);
    }

    // Build the UI
    list.innerHTML = years.map(year => {
        const existing = tempYearlyBudgets.find(yb => yb.year === year);
        const amount = existing ? existing.amount : 0;
        return `
            <div class="flex items-center space-x-3">
                <span class="w-16 text-sm font-medium text-gray-700">${year}</span>
                <input type="number" min="0" step="0.01" value="${amount}"
                    onchange="updateYearlyBudgetAmount(${year}, this.value)"
                    class="flex-1 px-2 py-1 border border-gray-300 rounded text-sm">
                <span class="text-xs text-gray-500">$</span>
            </div>
        `;
    }).join('');

    // Check if allocations match total
    const allocated = tempYearlyBudgets.reduce((sum, yb) => sum + (yb.amount || 0), 0);
    if (Math.abs(allocated - totalBudget) > 0.01 && totalBudget > 0) {
        warning.classList.remove('hidden');
        warning.textContent = `Warning: Allocated $${allocated.toLocaleString()} of $${totalBudget.toLocaleString()} total budget`;
    } else {
        warning.classList.add('hidden');
    }
}

function updateYearlyBudgetAmount(year, value) {
    const amount = parseFloat(value) || 0;
    const existing = tempYearlyBudgets.find(yb => yb.year === year);
    if (existing) {
        existing.amount = amount;
    } else {
        tempYearlyBudgets.push({ year, amount });
    }
    updateYearlyBudgetUI();
}

async function saveProject(e) {
    e.preventDefault();
    const id = document.getElementById('project-id').value;
    const data = {
        name: document.getElementById('project-name').value,
        ownerId: parseInt(document.getElementById('project-owner').value) || null,
        location: document.getElementById('project-location').value || null,
        priority: document.getElementById('project-priority').value,
        status: document.getElementById('project-status').value,
        progress: parseInt(document.getElementById('project-progress').value) || 0,
        startDate: document.getElementById('project-start-date').value,
        endDate: document.getElementById('project-end-date').value,
        estimatedHoursPerWeek: parseInt(document.getElementById('project-hours').value) || 0,
        budget: parseFloat(document.getElementById('project-budget').value) || 0,
        spent: parseFloat(document.getElementById('project-spent').value) || 0,
        notes: document.getElementById('project-notes').value,
        // Note: jiraKey removed - now managed via separate API endpoints
        yearlyBudgets: tempYearlyBudgets.filter(yb => yb.amount > 0)
    };
    
    try {
        let response;
        if (id) {
            response = await fetch(`${API}/api/projects/${id}`, { method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(data) });
        } else {
            response = await fetch(`${API}/api/projects`, { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(data) });
        }
        if (await handleApiError(response)) return;
        if (!response.ok) throw new Error('Failed to save');
        closeModal('project');
        await loadData();
        showToast('Project saved successfully', 'success');
    } catch (err) {
        showToast('Failed to save project', 'error');
    }
}

async function deleteProject() {
    const id = document.getElementById('project-id').value;
    if (!confirm('Cancel this project? This will un-allocate all resources and mark it as Cancelled.')) return;
    
    try {
        const response = await fetch(`${API}/api/projects/${id}`, { method: 'DELETE' });
        if (await handleApiError(response)) return;
        if (!response.ok) throw new Error('Failed to cancel');
        closeModal('project');
        await loadData();
        showToast('Project cancelled successfully', 'success');
    } catch (err) {
        showToast('Failed to cancel project', 'error');
    }
}

// ============================================================================
// Jira Issue Management (Multiple Issues Per Project)
// ============================================================================

async function loadProjectJiraIssues(projectId) {
    const container = document.getElementById('project-jira-list');
    container.innerHTML = '<span class="text-gray-500 text-sm">Loading...</span>';
    
    try {
        const response = await fetch(`${API}/api/projects/${projectId}/jira`);
        const jiraIssues = await response.json();
        
        renderJiraIssueList(jiraIssues);
    } catch (err) {
        console.error('Failed to load Jira issues:', err);
        container.innerHTML = '<span class="text-red-500 text-sm">Failed to load Jira issues</span>';
    }
}

function renderJiraIssueList(jiraIssues) {
    const container = document.getElementById('project-jira-list');
    
    if (!jiraIssues || jiraIssues.length === 0) {
        container.innerHTML = '<span class="text-gray-500 text-sm italic">No Jira issues linked yet</span>';
        return;
    }
    
    container.innerHTML = jiraIssues.map(ji => `
        <div class="flex items-center space-x-1 px-2 py-1 bg-blue-50 text-blue-700 text-xs rounded border border-blue-200 font-mono">
            <span>${ji.jiraKey}</span>
            <button onclick="removeJiraIssueFromProject('${ji.jiraKey}')" 
                    class="ml-1 text-blue-700 hover:text-blue-900 hover:bg-blue-100 rounded px-1"
                    title="Remove ${ji.jiraKey}">
                ×
            </button>
        </div>
    `).join('');
}

async function addJiraIssueToProject() {
    const projectId = document.getElementById('project-id').value;
    const input = document.getElementById('project-jira-key-input');
    const jiraKey = input.value.trim().toUpperCase();
    
    if (!jiraKey) {
        showToast('Please enter a Jira key', 'error');
        return;
    }
    
    if (!projectId) {
        showToast('Please save the project first before adding Jira issues', 'error');
        return;
    }
    
    try {
        const response = await fetch(`${API}/api/projects/${projectId}/jira`, {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ jiraKey })
        });
        
        if (!response.ok) {
            const error = await response.json();
            showToast(error.error || 'Failed to add Jira issue', 'error');
            return;
        }
        
        input.value = ''; // Clear input
        await loadProjectJiraIssues(projectId); // Reload the list
        await loadData(); // Refresh main project data
        showToast(`Added ${jiraKey}`, 'success');
    } catch (err) {
        showToast('Failed to add Jira issue', 'error');
        console.error(err);
    }
}

async function removeJiraIssueFromProject(jiraKey) {
    const projectId = document.getElementById('project-id').value;
    
    if (!confirm(`Remove ${jiraKey} from this project?`)) return;
    
    try {
        const response = await fetch(`${API}/api/projects/${projectId}/jira/${jiraKey}`, {
            method: 'DELETE'
        });
        
        if (await handleApiError(response)) return;
        if (!response.ok) throw new Error('Failed to remove Jira issue');
        
        await loadProjectJiraIssues(projectId); // Reload the list
        await loadData(); // Refresh main project data
        showToast(`Removed ${jiraKey}`, 'success');
    } catch (err) {
        showToast('Failed to remove Jira issue', 'error');
        console.error(err);
    }
}

// ============================================================================
// Expense Modal
// ============================================================================

function openExpenseModal(projectId) {
    const p = projects.find(x => x.id === projectId);
    currentProject = p;
    document.getElementById('expense-project-id').value = projectId;
    document.getElementById('expense-project-name').textContent = p.name;
    updateExpenseDisplay();
    document.getElementById('modal-expense').classList.remove('hidden');
}

function updateExpenseDisplay() {
    const p = currentProject;
    document.getElementById('expense-budget').textContent = `$${p.budget.toLocaleString()}`;
    document.getElementById('expense-spent').textContent = `$${p.spent.toLocaleString()}`;
    const remaining = p.budget - p.spent;
    document.getElementById('expense-remaining').textContent = `$${remaining.toLocaleString()}`;
    document.getElementById('expense-remaining').className = `text-xl font-bold ${remaining < 0 ? 'text-red-600' : 'text-green-600'}`;
    const pct = p.budget > 0 ? Math.round((p.spent / p.budget) * 100) : 0;
    document.getElementById('expense-percent').textContent = `${pct}%`;
    document.getElementById('expense-progress-bar').style.width = `${Math.min(pct, 100)}%`;
    document.getElementById('expense-progress-bar').className = `h-3 rounded-full transition-all duration-300 ${pct > 100 ? 'bg-red-600' : 'bg-green-600'}`;
    
    const list = document.getElementById('expenses-list');
    if (p.expenses.length === 0) {
        list.innerHTML = '<p class="text-gray-500 text-center py-6">No expenses recorded yet</p>';
    } else {
        list.innerHTML = p.expenses.sort((a, b) => new Date(b.date) - new Date(a.date)).map(e => `
            <div class="flex items-center justify-between p-3 bg-gray-50 rounded-lg border border-gray-200">
                <div class="flex-1">
                    <div class="flex items-center space-x-3">
                        <span class="px-2 py-1 bg-blue-100 text-blue-800 text-xs rounded font-medium">${e.category}</span>
                        <span class="font-medium text-gray-800">${e.description}</span>
                    </div>
                    <p class="text-sm text-gray-500 mt-1">${e.date}</p>
                </div>
                <div class="flex items-center space-x-3">
                    <span class="text-lg font-bold text-gray-800">$${e.amount.toLocaleString()}</span>
                    <button onclick="deleteExpense(${e.id})" class="p-2 text-red-600 hover:bg-red-50 rounded">
                        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path></svg>
                    </button>
                </div>
            </div>
        `).join('');
    }
}

async function addExpense() {
    const projectId = document.getElementById('expense-project-id').value;
    const data = {
        date: document.getElementById('new-expense-date').value,
        amount: parseFloat(document.getElementById('new-expense-amount').value) || 0,
        category: document.getElementById('new-expense-category').value,
        description: document.getElementById('new-expense-description').value
    };
    
    if (data.amount <= 0 || !data.description) {
        showToast('Please fill in amount and description', 'error');
        return;
    }
    
    try {
        const response = await fetch(`${API}/api/projects/${projectId}/expenses`, { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(data) });
        if (await handleApiError(response)) return;
        if (!response.ok) throw new Error('Failed to add expense');
        await loadData();
        currentProject = projects.find(p => p.id == projectId);
        updateExpenseDisplay();
        document.getElementById('new-expense-amount').value = '';
        document.getElementById('new-expense-description').value = '';
        showToast('Expense added', 'success');
    } catch (err) {
        showToast('Failed to add expense', 'error');
    }
}

async function deleteExpense(id) {
    if (!confirm('Delete this expense?')) return;
    const projectId = document.getElementById('expense-project-id').value;
    try {
        const response = await fetch(`${API}/api/expenses/${id}`, { method: 'DELETE' });
        if (await handleApiError(response)) return;
        if (!response.ok) throw new Error('Failed to delete expense');
        await loadData();
        currentProject = projects.find(p => p.id == projectId);
        updateExpenseDisplay();
        showToast('Expense deleted', 'success');
    } catch (err) {
        showToast('Failed to delete expense', 'error');
    }
}

// ============================================================================
// Milestone Modal
// ============================================================================

function openMilestoneModal(projectId) {
    const p = projects.find(x => x.id === projectId);
    currentProject = p;
    document.getElementById('milestone-project-id').value = projectId;
    document.getElementById('milestone-project-name').textContent = p.name;
    updateMilestoneDisplay();
    document.getElementById('modal-milestone').classList.remove('hidden');
}

function updateMilestoneDisplay() {
    const p = currentProject;
    const list = document.getElementById('milestones-list');
    
    if (p.milestones.length === 0) {
        list.innerHTML = '<p class="text-gray-500 text-center py-6">No milestones added yet</p>';
    } else {
        list.innerHTML = p.milestones.sort((a, b) => new Date(a.plannedDate) - new Date(b.plannedDate)).map(m => {
            const isOverdue = !m.actualDate && new Date(m.plannedDate) < new Date();
            const bgClass = m.status === 'completed' ? 'bg-green-50 border-green-200' : (m.status === 'at-risk' || isOverdue) ? 'bg-yellow-50 border-yellow-200' : 'bg-gray-50 border-gray-200';
            const iconClass = m.status === 'completed' ? 'text-green-600' : m.status === 'at-risk' ? 'text-yellow-600' : 'text-gray-400';
            const isEditing = editingMilestoneId === m.id;
            
            if (isEditing) {
                // Editing mode - show inline form
                return `
                    <div class="p-3 rounded-lg border ${bgClass}">
                        <div class="space-y-2">
                            <input type="text" id="edit-milestone-name-${m.id}" value="${m.name}" 
                                class="w-full px-2 py-1 border border-gray-300 rounded text-sm" 
                                placeholder="Milestone name">
                            <div class="grid grid-cols-2 gap-2">
                                <input type="date" id="edit-milestone-date-${m.id}" value="${m.plannedDate}" 
                                    class="px-2 py-1 border border-gray-300 rounded text-sm">
                                <select id="edit-milestone-status-${m.id}" 
                                    class="px-2 py-1 border border-gray-300 rounded text-sm">
                                    <option value="pending" ${m.status === 'pending' ? 'selected' : ''}>Pending</option>
                                    <option value="at-risk" ${m.status === 'at-risk' ? 'selected' : ''}>At Risk</option>
                                    <option value="completed" ${m.status === 'completed' ? 'selected' : ''}>Completed</option>
                                </select>
                            </div>
                            <div class="flex space-x-2">
                                <button onclick="saveMilestoneEdit(${m.id})" 
                                    class="flex-1 px-3 py-1 text-xs bg-blue-600 text-white rounded hover:bg-blue-700">
                                    Save
                                </button>
                                <button onclick="cancelMilestoneEdit()" 
                                    class="flex-1 px-3 py-1 text-xs bg-gray-300 text-gray-700 rounded hover:bg-gray-400">
                                    Cancel
                                </button>
                            </div>
                        </div>
                    </div>
                `;
            } else {
                // View mode - show milestone with edit button
                const assignmentCount = (m.assignments || []).length;
                const totalHours = (m.assignments || []).reduce((sum, a) => sum + a.hoursPerWeek, 0);
                const dateRange = m.startDate && m.endDate ? `${m.startDate} → ${m.endDate}` : '';
                return `
                    <div class="p-3 rounded-lg border ${bgClass}">
                        <div class="flex items-center justify-between">
                            <div class="flex-1">
                                <div class="flex items-center space-x-2">
                                    <span class="${iconClass}">●</span>
                                    <span class="font-medium text-gray-800">${m.name}</span>
                                </div>
                                <div class="mt-1 ml-4 text-sm text-gray-600">
                                    Planned: ${m.plannedDate}
                                    ${m.actualDate ? `<span class="ml-3">• Completed: ${m.actualDate}</span>` : ''}
                                    ${isOverdue && !m.actualDate ? '<span class="ml-3 text-red-600 font-medium">• OVERDUE</span>' : ''}
                                </div>
                                ${dateRange ? `<div class="mt-1 ml-4 text-xs text-gray-500">Date range: ${dateRange}</div>` : ''}
                                <div class="mt-1 ml-4 text-xs ${assignmentCount > 0 ? 'text-green-600' : 'text-gray-400'}">
                                    ${assignmentCount > 0 ? `${assignmentCount} engineer(s) assigned • ${totalHours} hrs/week` : 'No engineers assigned'}
                                </div>
                            </div>
                            <div class="flex items-center space-x-2">
                                <button onclick="openMilestoneAssignmentModal(${m.id})"
                                    class="px-3 py-1 text-xs bg-green-100 text-green-800 rounded hover:bg-green-200" title="Assign engineers">
                                    Assign
                                </button>
                                ${m.status !== 'completed' ? `
                                    <button onclick="updateMilestoneStatus(${m.id}, 'completed')" class="px-3 py-1 text-xs bg-blue-100 text-blue-800 rounded hover:bg-blue-200">Complete</button>
                                    ${m.status !== 'at-risk' ? `<button onclick="updateMilestoneStatus(${m.id}, 'at-risk')" class="px-3 py-1 text-xs bg-yellow-100 text-yellow-800 rounded hover:bg-yellow-200">At Risk</button>` : ''}
                                ` : ''}
                                <button onclick="editMilestone(${m.id})"
                                    class="p-2 text-blue-600 hover:bg-blue-50 rounded" title="Edit milestone">
                                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"></path>
                                    </svg>
                                </button>
                                <button onclick="deleteMilestone(${m.id})" class="p-2 text-red-600 hover:bg-red-50 rounded">
                                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path></svg>
                                </button>
                            </div>
                        </div>
                    </div>
                `;
            }
        }).join('');
    }
}

async function addMilestone() {
    const projectId = document.getElementById('milestone-project-id').value;
    const status = document.getElementById('new-milestone-status').value;
    const data = {
        name: document.getElementById('new-milestone-name').value,
        plannedDate: document.getElementById('new-milestone-date').value,
        status: status,
        actualDate: status === 'completed' ? new Date().toISOString().split('T')[0] : null
    };
    
    if (!data.name || !data.plannedDate) {
        showToast('Please fill in name and date', 'error');
        return;
    }
    
    try {
        const response = await fetch(`${API}/api/projects/${projectId}/milestones`, { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(data) });
        if (await handleApiError(response)) return;
        if (!response.ok) throw new Error('Failed to add milestone');
        await loadData();
        currentProject = projects.find(p => p.id == projectId);
        updateMilestoneDisplay();
        document.getElementById('new-milestone-name').value = '';
        document.getElementById('new-milestone-date').value = '';
        document.getElementById('new-milestone-status').value = 'pending';
        showToast('Milestone added', 'success');
    } catch (err) {
        showToast('Failed to add milestone', 'error');
    }
}

async function updateMilestoneStatus(id, status) {
    const projectId = document.getElementById('milestone-project-id').value;
    const data = { status };
    if (status === 'completed') data.actualDate = new Date().toISOString().split('T')[0];
    
    try {
        const response = await fetch(`${API}/api/milestones/${id}`, { method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(data) });
        if (await handleApiError(response)) return;
        if (!response.ok) throw new Error('Failed to update milestone');
        await loadData();
        currentProject = projects.find(p => p.id == projectId);
        updateMilestoneDisplay();
        showToast('Milestone updated', 'success');
    } catch (err) {
        showToast('Failed to update milestone', 'error');
    }
}

async function deleteMilestone(id) {
    if (!confirm('Delete this milestone?')) return;
    const projectId = document.getElementById('milestone-project-id').value;
    try {
        const response = await fetch(`${API}/api/milestones/${id}`, { method: 'DELETE' });
        if (await handleApiError(response)) return;
        if (!response.ok) throw new Error('Failed to delete milestone');
        await loadData();
        currentProject = projects.find(p => p.id == projectId);
        editingMilestoneId = null;
        updateMilestoneDisplay();
        showToast('Milestone deleted', 'success');
    } catch (err) {
        showToast('Failed to delete milestone', 'error');
    }
}

function editMilestone(id) {
    editingMilestoneId = id;
    updateMilestoneDisplay();
}

function cancelMilestoneEdit() {
    editingMilestoneId = null;
    updateMilestoneDisplay();
}

async function saveMilestoneEdit(id) {
    const projectId = document.getElementById('milestone-project-id').value;
    const name = document.getElementById(`edit-milestone-name-${id}`).value;
    const plannedDate = document.getElementById(`edit-milestone-date-${id}`).value;
    const status = document.getElementById(`edit-milestone-status-${id}`).value;
    
    if (!name || !plannedDate) {
        showToast('Please fill in name and date', 'error');
        return;
    }
    
    const data = {
        name: name,
        plannedDate: plannedDate,
        status: status,
        actualDate: status === 'completed' ? new Date().toISOString().split('T')[0] : null
    };
    
    try {
        const response = await fetch(`${API}/api/milestones/${id}`, {
            method: 'PUT',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify(data)
        });
        
        if (await handleApiError(response)) return;
        if (!response.ok) throw new Error('Failed to update milestone');
        await loadData();
        currentProject = projects.find(p => p.id == projectId);
        editingMilestoneId = null;
        updateMilestoneDisplay();
        showToast('Milestone updated', 'success');
    } catch (err) {
        showToast('Failed to update milestone', 'error');
    }
}

// ============================================================================
// Milestone Assignment Modal
// ============================================================================

let currentMilestoneForAssignment = null;

function openMilestoneAssignmentModal(milestoneId) {
    // Find the milestone across all projects
    let milestone = null;
    let project = null;
    for (const p of projects) {
        const m = p.milestones.find(x => x.id === milestoneId);
        if (m) {
            milestone = m;
            project = p;
            break;
        }
    }

    if (!milestone) {
        showToast('Milestone not found', 'error');
        return;
    }

    currentMilestoneForAssignment = milestone;
    document.getElementById('milestone-assignment-id').value = milestoneId;
    document.getElementById('milestone-assignment-name').textContent = `${project.name} - ${milestone.name}`;

    const dateRange = milestone.startDate && milestone.endDate
        ? `${milestone.startDate} → ${milestone.endDate}`
        : 'Date range will be calculated automatically';
    document.getElementById('milestone-assignment-dates').textContent = dateRange;

    // Populate engineer dropdown
    const select = document.getElementById('new-milestone-assignment-engineer');
    select.innerHTML = engineers.map(e => `<option value="${e.id}">${e.name}</option>`).join('');

    updateMilestoneAssignmentsDisplay();
    document.getElementById('modal-milestone-assignment').classList.remove('hidden');
}

function updateMilestoneAssignmentsDisplay() {
    const list = document.getElementById('milestone-assignments-list');
    const assignments = currentMilestoneForAssignment.assignments || [];

    if (assignments.length === 0) {
        list.innerHTML = '<p class="text-gray-500 text-center py-4">No engineers assigned to this milestone</p>';
    } else {
        list.innerHTML = assignments.map(a => {
            const engineer = engineers.find(e => e.id === a.engineerId);
            const capacity = engineer ? Math.round((a.hoursPerWeek / engineer.totalHours) * 100) : 0;
            return `
                <div class="flex items-center justify-between p-3 bg-gray-50 rounded-lg border border-gray-200">
                    <div>
                        <span class="font-medium text-gray-800">${a.engineer}</span>
                        <span class="text-sm text-gray-600 ml-2">${a.hoursPerWeek} hrs/week</span>
                        <span class="text-xs text-gray-500 ml-2">(${capacity}% capacity)</span>
                    </div>
                    <button onclick="removeMilestoneAssignment(${a.id})"
                        class="p-2 text-red-600 hover:bg-red-50 rounded" title="Remove assignment">
                        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path>
                        </svg>
                    </button>
                </div>
            `;
        }).join('');
    }
}

async function addMilestoneAssignment() {
    const milestoneId = document.getElementById('milestone-assignment-id').value;
    const engineerId = document.getElementById('new-milestone-assignment-engineer').value;
    const hours = parseInt(document.getElementById('new-milestone-assignment-hours').value);

    if (!hours || hours <= 0) {
        showToast('Please enter hours per week', 'error');
        return;
    }

    try {
        const response = await fetch(`${API}/api/milestones/${milestoneId}/assignments`, {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ engineerId: parseInt(engineerId), hoursPerWeek: hours })
        });

        if (!response.ok) {
            const err = await response.json();
            showToast(err.error || 'Failed to add assignment', 'error');
            return;
        }

        await loadData();

        // Refresh the milestone data
        for (const p of projects) {
            const m = p.milestones.find(x => x.id == milestoneId);
            if (m) {
                currentMilestoneForAssignment = m;
                break;
            }
        }

        updateMilestoneAssignmentsDisplay();
        // Also update the milestone modal display if open
        if (currentProject) {
            currentProject = projects.find(p => p.id === currentProject.id);
            updateMilestoneDisplay();
        }
        document.getElementById('new-milestone-assignment-hours').value = '';
        showToast('Engineer assigned to milestone', 'success');
    } catch (err) {
        showToast('Failed to add assignment', 'error');
    }
}

async function removeMilestoneAssignment(assignmentId) {
    if (!confirm('Remove this assignment?')) return;

    const milestoneId = document.getElementById('milestone-assignment-id').value;

    try {
        const response = await fetch(`${API}/api/milestone-assignments/${assignmentId}`, { method: 'DELETE' });
        if (await handleApiError(response)) return;
        if (!response.ok) throw new Error('Failed to remove assignment');
        await loadData();

        // Refresh the milestone data
        for (const p of projects) {
            const m = p.milestones.find(x => x.id == milestoneId);
            if (m) {
                currentMilestoneForAssignment = m;
                break;
            }
        }

        updateMilestoneAssignmentsDisplay();
        // Also update the milestone modal display if open
        if (currentProject) {
            currentProject = projects.find(p => p.id === currentProject.id);
            updateMilestoneDisplay();
        }
        showToast('Assignment removed', 'success');
    } catch (err) {
        showToast('Failed to remove assignment', 'error');
    }
}

// ============================================================================
// Task Modal
// ============================================================================

function openTaskModal(projectId) {
    const p = projects.find(x => x.id === projectId);
    currentProject = p;
    document.getElementById('task-project-id').value = projectId;
    document.getElementById('task-project-name').textContent = p.name;
    
    const select = document.getElementById('new-task-engineer');
    select.innerHTML = engineers.map(e => `<option value="${e.id}">${e.name}</option>`).join('');
    
    updateTaskDisplay();
    document.getElementById('modal-task').classList.remove('hidden');
}

function updateTaskDisplay() {
    const p = currentProject;
    const list = document.getElementById('tasks-list');
    const summary = document.getElementById('task-summary');
    
    if (p.tasks.length === 0) {
        list.innerHTML = '<p class="text-gray-500 text-center py-6">No team members assigned yet</p>';
        summary.classList.add('hidden');
    } else {
        list.innerHTML = p.tasks.map((t, idx) => {
            const eng = engineers.find(e => e.name === t.engineer);
            const capacityPct = eng ? Math.round((t.hoursPerWeek / eng.totalHours) * 100) : 0;
            return `
                <div class="p-3 bg-gray-50 rounded-lg border border-gray-200">
                    <div class="flex items-center justify-between mb-2">
                        <div class="flex-1">
                            <p class="font-medium text-gray-800">${t.engineer}</p>
                            <p class="text-xs text-gray-500">${eng?.role || ''}</p>
                        </div>
                        <div class="text-right mr-3">
                            <p class="text-lg font-bold text-gray-800">${t.hoursPerWeek} hrs/week</p>
                            <p class="text-xs text-gray-500">${capacityPct}% of capacity</p>
                        </div>
                        <button onclick="deleteTask(${t.id})" class="p-2 text-red-600 hover:bg-red-50 rounded">
                            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path></svg>
                        </button>
                    </div>
                    <div class="flex items-center space-x-2">
                        <input type="number" id="edit-hours-${t.id}" value="${t.hoursPerWeek}" min="0" max="40" class="flex-1 px-3 py-1 text-sm border border-gray-300 rounded">
                        <button onclick="updateTaskHours(${t.id})" class="px-3 py-1 text-sm bg-blue-600 text-white rounded hover:bg-blue-700">Update</button>
                    </div>
                </div>
            `;
        }).join('');
        
        const totalHours = p.tasks.reduce((sum, t) => sum + t.hoursPerWeek, 0);
        document.getElementById('task-total-hours').textContent = `${totalHours} hrs/week`;
        document.getElementById('task-member-count').textContent = p.tasks.length;
        summary.classList.remove('hidden');
    }
}

async function updateTaskHours(taskId) {
    const projectId = document.getElementById('task-project-id').value;
    const newHours = parseInt(document.getElementById(`edit-hours-${taskId}`).value) || 0;
    
    if (newHours <= 0) {
        showToast('Hours must be greater than 0', 'error');
        return;
    }
    
    try {
        const response = await fetch(`${API}/api/tasks/${taskId}`, { 
            method: 'PUT', 
            headers: {'Content-Type': 'application/json'}, 
            body: JSON.stringify({ hoursPerWeek: newHours }) 
        });
        if (await handleApiError(response)) return;
        if (!response.ok) throw new Error('Failed to update hours');
        await loadData();
        currentProject = projects.find(p => p.id == projectId);
        updateTaskDisplay();
        showToast('Hours updated', 'success');
    } catch (err) {
        showToast('Failed to update hours', 'error');
    }
}

async function addTask() {
    const projectId = document.getElementById('task-project-id').value;
    const data = {
        engineerId: parseInt(document.getElementById('new-task-engineer').value),
        hoursPerWeek: parseInt(document.getElementById('new-task-hours').value) || 0
    };
    
    if (data.hoursPerWeek <= 0) {
        showToast('Please enter hours per week', 'error');
        return;
    }
    
    try {
        const response = await fetch(`${API}/api/projects/${projectId}/tasks`, { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(data) });
        if (await handleApiError(response)) return;
        if (!response.ok) throw new Error('Failed to add assignment');
        await loadData();
        currentProject = projects.find(p => p.id == projectId);
        updateTaskDisplay();
        document.getElementById('new-task-hours').value = '';
        showToast('Assignment added', 'success');
    } catch (err) {
        showToast('Failed to add assignment (engineer may already be assigned)', 'error');
    }
}

async function deleteTask(id) {
    if (!confirm('Remove this assignment?')) return;
    const projectId = document.getElementById('task-project-id').value;
    try {
        const response = await fetch(`${API}/api/tasks/${id}`, { method: 'DELETE' });
        if (await handleApiError(response)) return;
        if (!response.ok) throw new Error('Failed to remove assignment');
        await loadData();
        currentProject = projects.find(p => p.id == projectId);
        updateTaskDisplay();
        showToast('Assignment removed', 'success');
    } catch (err) {
        showToast('Failed to remove assignment', 'error');
    }
}

// ============================================================================
// Roadmap Tab
// ============================================================================

function renderRoadmap() {
    const container = document.getElementById('content-roadmap');
    const currentYear = new Date().getFullYear();
    const yearOptions = [currentYear - 1, currentYear, currentYear + 1, currentYear + 2, currentYear + 3, currentYear + 4];
    const uniqueOwners = [...new Set(projects.map(p => p.owner).filter(Boolean))];
    const locations = ['Module Line', 'Pack Line', 'Line Agnostic'];
    const priorities = ['Critical', 'High', 'Medium', 'Low'];
    const statuses = ['On Track', 'At Risk', 'Behind', 'Planned', 'Completed', 'Cancelled'];
    const hasActiveFilters = ownerFilters.length > 0 || priorityFilters.length > 0 ||
                             statusFilters.length > 0 || locationFilters.length > 0;
    const filteredProjects = getFilteredProjects();

    container.innerHTML = `
        <div class="flex justify-between items-center mb-4">
            <h2 class="text-2xl font-bold text-gray-800">Project Roadmap</h2>
            ${canCreateProject() ? `<button onclick="openProjectModal()" class="flex items-center space-x-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4"></path></svg>
                <span>Add Planned Project</span>
            </button>` : ''}
        </div>

        <!-- Filters -->
        <div class="bg-white rounded-lg shadow-md p-4 mb-4">
            <div class="flex items-center space-x-4 mb-4">
                <svg class="w-5 h-5 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z"></path></svg>
                <span class="font-medium text-gray-700">Filters:</span>
                ${hasActiveFilters ? `<button onclick="clearFilters(); renderRoadmap();" class="text-sm text-blue-600 hover:text-blue-700">Clear Filters</button>` : ''}
                <span class="text-sm text-gray-600">Showing ${filteredProjects.length} of ${projects.length} projects</span>
            </div>
            <div class="grid grid-cols-4 gap-4">
                <div>
                    <label class="block text-sm font-medium text-gray-700 mb-1">Location</label>
                    ${createMultiSelectFilter('roadmap-location', 'All Locations', locations, locationFilters, 'handleRoadmapLocationFilterChange')}
                </div>
                <div>
                    <label class="block text-sm font-medium text-gray-700 mb-1">Owner</label>
                    ${createMultiSelectFilter('roadmap-owner', 'All Owners', uniqueOwners, ownerFilters, 'handleRoadmapOwnerFilterChange')}
                </div>
                <div>
                    <label class="block text-sm font-medium text-gray-700 mb-1">Priority</label>
                    ${createMultiSelectFilter('roadmap-priority', 'All Priorities', priorities, priorityFilters, 'handleRoadmapPriorityFilterChange')}
                </div>
                <div>
                    <label class="block text-sm font-medium text-gray-700 mb-1">Status</label>
                    ${createMultiSelectFilter('roadmap-status', 'All Statuses', statuses, statusFilters, 'handleRoadmapStatusFilterChange')}
                </div>
            </div>
            <div class="mt-4 flex items-center space-x-2">
                <input type="checkbox" id="showMilestonesToggle" ${showMilestones ? 'checked' : ''} onchange="showMilestones = this.checked; renderRoadmap();" class="rounded">
                <label for="showMilestonesToggle" class="text-sm font-medium text-gray-700">Show Milestones</label>
            </div>
        </div>
        
        <!-- Date Range Selector -->
        <div class="bg-white rounded-lg shadow-md p-4 mb-4">
            <div class="flex items-center space-x-4 mb-2">
                <svg class="w-5 h-5 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"></path></svg>
                <span class="font-medium text-gray-700">Timeline:</span>
            </div>
            <div class="flex items-center space-x-2 flex-wrap gap-2">
                ${yearOptions.map(year => `
                    <button onclick="setGanttDateRange('${year}')" class="px-3 py-1 rounded ${ganttDateRange === String(year) ? 'bg-blue-600 text-white' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}">${year}</button>
                `).join('')}
                <button onclick="setGanttDateRange('all')" class="px-3 py-1 rounded ${ganttDateRange === 'all' ? 'bg-blue-600 text-white' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}">All Time</button>
                <button onclick="setGanttDateRange('custom')" class="px-3 py-1 rounded ${ganttDateRange === 'custom' ? 'bg-blue-600 text-white' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}">Custom</button>
            </div>
            ${ganttDateRange === 'custom' ? `
            <div class="mt-3 flex items-center space-x-4">
                <div>
                    <label class="block text-sm text-gray-600 mb-1">Start Date</label>
                    <input type="date" id="gantt-custom-start" value="${ganttCustomStart}" onchange="ganttCustomStart = this.value; renderRoadmap();" class="px-3 py-1 border border-gray-300 rounded">
                </div>
                <div>
                    <label class="block text-sm text-gray-600 mb-1">End Date</label>
                    <input type="date" id="gantt-custom-end" value="${ganttCustomEnd}" onchange="ganttCustomEnd = this.value; renderRoadmap();" class="px-3 py-1 border border-gray-300 rounded">
                </div>
            </div>` : ''}
        </div>
        
        <!-- Gantt Chart -->
        <div class="bg-white rounded-lg shadow-md p-4 mb-4">
            <h3 class="text-lg font-semibold text-gray-800 mb-4">
                Project Timeline - ${ganttDateRange === 'all' ? 'All Time' : ganttDateRange === 'custom' ? 'Custom Range' : ganttDateRange}
                ${hasActiveFilters ? '<span class="text-sm text-gray-500 ml-2">(Filtered)</span>' : ''}
            </h3>
            <div class="chart-container" style="height: ${Math.max(300, filteredProjects.length * 40)}px;"><canvas id="gantt-chart"></canvas></div>
        </div>
        
        <!-- Capacity Chart -->
        <div class="bg-white rounded-lg shadow-md p-4 mb-4">
            <h3 class="text-lg font-semibold text-gray-800 mb-4">
                Team Capacity Forecast
                ${hasActiveFilters ? '<span class="text-sm text-gray-500 ml-2">(Based on Filtered Projects)</span>' : ''}
            </h3>
            <div class="chart-container"><canvas id="capacity-chart"></canvas></div>
        </div>
        
        <!-- Projects & Resource Impact -->
        <div class="bg-white rounded-lg shadow-md p-4">
            <h3 class="text-lg font-semibold text-gray-800 mb-4">Projects & Resource Impact</h3>
            <div class="space-y-3">
                ${filteredProjects.map(project => {
                    const totalHours = project.tasks.reduce((sum, t) => sum + t.hoursPerWeek, 0);
                    const ownerTask = project.tasks.find(t => t.engineer === project.owner);
                    const ownerEng = engineers.find(e => e.name === project.owner);
                    const ownerCapacity = ownerEng?.totalHours || 40;
                    const ownerPct = ownerTask ? Math.round((ownerTask.hoursPerWeek / ownerCapacity) * 100) : 0;
                    
                    return `
                    <div class="border border-gray-200 rounded-lg p-3">
                        <div class="flex justify-between items-start">
                            <div>
                                <h4 class="font-medium text-gray-800">${project.name}</h4>
                                <p class="text-sm text-gray-600 mt-1">
                                    ${totalHours} hours/week total
                                    ${ownerTask ? ` • ${ownerTask.hoursPerWeek}h from ${project.owner} (${ownerPct}% of capacity)` : ''}
                                </p>
                                <p class="text-xs text-gray-500 mt-1">${project.startDate} to ${project.endDate}</p>
                            </div>
                            <span class="px-2 py-1 rounded text-xs font-medium ${getStatusClass(project.status)}">${project.status}</span>
                        </div>
                    </div>
                    `;
                }).join('')}
            </div>
        </div>
    `;
    
    renderGanttChart();
    renderCapacityChart();
}

function setGanttDateRange(range) {
    ganttDateRange = range;
    renderRoadmap();
}

function setResourceDateRange(range) {
    resourceDateRange = range;
    renderResources();
}

function renderGanttChart() {
    const ctx = document.getElementById('gantt-chart');
    if (!ctx) return;
    
    // Destroy previous chart instance to prevent Canvas reuse errors
    if (ganttChartInstance) {
        ganttChartInstance.destroy();
    }
    
    // Get date range based on ganttDateRange selection
    let startDate, endDate;
    const currentYear = new Date().getFullYear();
    
    if (ganttDateRange === 'all') {
        // Show all projects - use very wide date range
        startDate = new Date('2020-01-01');
        endDate = new Date('2030-12-31');
    } else if (ganttDateRange === 'custom') {
        startDate = ganttCustomStart ? new Date(ganttCustomStart) : new Date(`${currentYear}-01-01`);
        endDate = ganttCustomEnd ? new Date(ganttCustomEnd) : new Date(`${currentYear}-12-31`);
    } else {
        // Specific year selected
        const year = parseInt(ganttDateRange);
        startDate = new Date(`${year}-01-01`);
        endDate = new Date(`${year}-12-31`);
    }
    
    // Filter projects by owner/priority/status AND date range
    const filteredProjects = getFilteredProjects().filter(p => {
        const pStart = new Date(p.startDate);
        const pEnd = new Date(p.endDate);
        // Include project if it overlaps with the selected date range
        return pStart <= endDate && pEnd >= startDate;
    });
    
    const sortedProjects = [...filteredProjects].sort((a, b) => new Date(a.startDate) - new Date(b.startDate));
    
    // Create single dataset with all projects to ensure proper alignment
    const projectLabels = sortedProjects.map(p => p.name);
    const projectData = sortedProjects.map((p, index) => {
        const pStart = new Date(p.startDate);
        const pEnd = new Date(p.endDate);
        return {
            x: [pStart, pEnd],
            y: index  // Use index instead of name to match labels array
        };
    });
    
    // Color mapping for each bar
    const backgroundColors = sortedProjects.map(p => getStatusColor(p.status, 0.7));
    const borderColors = sortedProjects.map(p => getStatusColor(p.status, 1));

    // Build datasets array
    const datasets = [{
        label: 'Project Timeline',
        data: projectData,
        backgroundColor: backgroundColors,
        borderColor: borderColors,
        borderWidth: 2,
        borderSkipped: false,
        barPercentage: 0.8
    }];

    // Add milestone markers if showMilestones is enabled
    if (showMilestones) {
        const milestoneData = [];
        const milestoneColors = [];
        sortedProjects.forEach((p, projectIndex) => {
            if (p.milestones && p.milestones.length > 0) {
                p.milestones.forEach(m => {
                    const milestoneDate = new Date(m.plannedDate);
                    if (milestoneDate >= startDate && milestoneDate <= endDate) {
                        milestoneData.push({
                            x: milestoneDate,
                            y: p.name,  // Use project name to match categorical y-axis
                            milestoneName: m.name,
                            projectName: p.name,
                            status: m.status
                        });
                        milestoneColors.push(m.status === 'completed' ? '#10b981' : m.status === 'missed' ? '#ef4444' : '#f59e0b');
                    }
                });
            }
        });

        if (milestoneData.length > 0) {
            datasets.push({
                label: 'Milestones',
                type: 'scatter',
                data: milestoneData,
                backgroundColor: milestoneColors,
                borderColor: '#ffffff',
                borderWidth: 2,
                pointRadius: 8,
                pointStyle: 'rectRot',
                pointHoverRadius: 10
            });
        }
    }

    // Custom plugin to draw "today" line
    const todayLinePlugin = {
        id: 'todayLine',
        afterDraw: (chart) => {
            const today = new Date();
            today.setHours(0, 0, 0, 0);

            // Check if today is within the visible range
            const xScale = chart.scales.x;
            if (today < xScale.min || today > xScale.max) return;

            const xPosition = xScale.getPixelForValue(today);
            const ctx = chart.ctx;
            const chartArea = chart.chartArea;

            ctx.save();

            // Draw "Today" label above the chart area
            ctx.fillStyle = '#000000';
            ctx.font = 'bold 11px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('Today', xPosition, chartArea.top - 8);

            // Draw dashed line starting at the top of the chart
            ctx.beginPath();
            ctx.setLineDash([5, 5]);
            ctx.strokeStyle = '#000000';
            ctx.lineWidth = 2;
            ctx.moveTo(xPosition, chartArea.top);
            ctx.lineTo(xPosition, chartArea.bottom);
            ctx.stroke();

            ctx.restore();
        }
    };

    ganttChartInstance = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: projectLabels,
            datasets: datasets
        },
        plugins: [todayLinePlugin],
        options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            layout: {
                padding: {
                    top: 20
                }
            },
            scales: {
                x: {
                    type: 'time',
                    time: {
                        unit: 'month',
                        displayFormats: {
                            month: 'MMM yyyy'
                        }
                    },
                    min: startDate,
                    max: endDate,
                    title: {
                        display: true,
                        text: 'Timeline'
                    },
                    grid: {
                        color: 'rgba(0, 0, 0, 0.05)'
                    }
                },
                y: {
                    grid: {
                        display: false
                    }
                }
            },
            plugins: {
                legend: {
                    display: false
                },
                tooltip: {
                    callbacks: {
                        title: function(context) {
                            const data = context[0].raw;
                            // Check if this is a milestone point
                            if (data.milestoneName) {
                                return data.milestoneName;
                            }
                            return sortedProjects[context[0].dataIndex]?.name || '';
                        },
                        label: function(context) {
                            const data = context.raw;
                            // Check if this is a milestone point
                            if (data.milestoneName) {
                                const date = new Date(data.x).toLocaleDateString();
                                return [
                                    `Project: ${data.projectName}`,
                                    `Date: ${date}`,
                                    `Status: ${data.status}`
                                ];
                            }
                            // Regular project bar
                            const project = sortedProjects[context.dataIndex];
                            if (!project) return '';
                            const start = new Date(data.x[0]).toLocaleDateString();
                            const end = new Date(data.x[1]).toLocaleDateString();
                            return [
                                `Timeline: ${start} - ${end}`,
                                `Status: ${project.status}`,
                                `Progress: ${project.progress}%`
                            ];
                        }
                    }
                }
            }
        }
    });
}

function getStatusColor(status, alpha = 1) {
    const colors = {
        'On Track': `rgba(16, 185, 129, ${alpha})`,
        'At Risk': `rgba(245, 158, 11, ${alpha})`,
        'Behind': `rgba(239, 68, 68, ${alpha})`,
        'Planned': `rgba(59, 130, 246, ${alpha})`,
        'Completed': `rgba(139, 92, 246, ${alpha})`,
        'Cancelled': `rgba(107, 114, 128, ${alpha})`
    };
    return colors[status] || `rgba(107, 114, 128, ${alpha})`;
}

function renderCapacityChart() {
    const ctx = document.getElementById('capacity-chart');
    if (!ctx) return;
    
    // Destroy previous chart instance
    if (capacityChartInstance) {
        capacityChartInstance.destroy();
    }
    
    const filteredProjects = getFilteredProjects();
    
    const capacityData = engineers.map(eng => {
        const nonProjectTotal = eng.nonProjectTime.reduce((sum, item) => sum + item.hours, 0);
        const projectHours = filteredProjects
            .filter(p => !['Planned', 'Completed', 'Cancelled'].includes(p.status))
            .flatMap(p => p.tasks)
            .filter(t => t.engineer === eng.name)
            .reduce((sum, t) => sum + t.hoursPerWeek, 0);
        const available = eng.totalHours - nonProjectTotal - projectHours;
        return { name: eng.name, nonProject: nonProjectTotal, project: projectHours, available: Math.max(0, available) };
    });
    
    capacityChartInstance = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: capacityData.map(d => d.name),
            datasets: [
                { label: 'Non-Project Time', data: capacityData.map(d => d.nonProject), backgroundColor: 'rgba(148, 163, 184, 0.8)' },
                { label: 'Project Work', data: capacityData.map(d => d.project), backgroundColor: 'rgba(59, 130, 246, 0.8)' },
                { label: 'Available', data: capacityData.map(d => d.available), backgroundColor: 'rgba(16, 185, 129, 0.8)' }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: { x: { stacked: true }, y: { stacked: true, title: { display: true, text: 'Hours/Week' } } },
            plugins: { legend: { display: true } }
        }
    });
}

// ============================================================================
// Milestones Tab
// ============================================================================

function renderMilestones() {
    const container = document.getElementById('content-milestones');
    const currentYear = new Date().getFullYear();
    const yearOptions = [currentYear - 1, currentYear, currentYear + 1, currentYear + 2, currentYear + 3, currentYear + 4];
    const hasActiveFilters = ownerFilters.length > 0 || priorityFilters.length > 0 || statusFilters.length > 0;
    
    // Get milestones from filtered projects based on date range
    const filteredProjects = getFilteredProjects();
    const dateRange = getMilestoneDateRange();
    
    const allMilestones = filteredProjects.flatMap(p => p.milestones.map(m => ({ ...m, projectName: p.name, projectId: p.id })))
        .filter(m => {
            const mDate = new Date(m.plannedDate);
            return mDate >= dateRange.start && mDate <= dateRange.end;
        });
    
    const completed = allMilestones.filter(m => m.status === 'completed').length;
    const atRisk = allMilestones.filter(m => m.status === 'at-risk').length;
    const overdue = allMilestones.filter(m => m.status !== 'completed' && new Date(m.plannedDate) < new Date()).length;
    const completionRate = allMilestones.length > 0 ? Math.round((completed / allMilestones.length) * 100) : 0;
    
    // Calculate variance
    const plannedByNow = allMilestones.filter(m => new Date(m.plannedDate) <= new Date()).length;
    const variance = completed - plannedByNow;
    
    container.innerHTML = `
        <h2 class="text-2xl font-bold text-gray-800 mb-4">Milestone Tracking</h2>
        
        <!-- Date Range Selector -->
        <div class="bg-white rounded-lg shadow-md p-4 mb-4">
            <div class="flex items-center space-x-4 mb-2">
                <svg class="w-5 h-5 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"></path></svg>
                <span class="font-medium text-gray-700">Date Range:</span>
            </div>
            <div class="flex items-center space-x-2 flex-wrap gap-2">
                ${yearOptions.map(year => `
                    <button onclick="setMilestoneDateRange('${year}')" class="px-3 py-1 rounded ${milestoneDateRange === String(year) ? 'bg-blue-600 text-white' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}">${year}</button>
                `).join('')}
                <button onclick="setMilestoneDateRange('all')" class="px-3 py-1 rounded ${milestoneDateRange === 'all' ? 'bg-blue-600 text-white' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}">All Time</button>
                <button onclick="setMilestoneDateRange('custom')" class="px-3 py-1 rounded ${milestoneDateRange === 'custom' ? 'bg-blue-600 text-white' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}">Custom</button>
            </div>
            ${milestoneDateRange === 'custom' ? `
            <div class="mt-3 flex items-center space-x-4">
                <div>
                    <label class="block text-sm text-gray-600 mb-1">Start Date</label>
                    <input type="date" value="${milestoneCustomStart}" onchange="milestoneCustomStart = this.value; renderMilestones();" class="px-3 py-1 border border-gray-300 rounded">
                </div>
                <div>
                    <label class="block text-sm text-gray-600 mb-1">End Date</label>
                    <input type="date" value="${milestoneCustomEnd}" onchange="milestoneCustomEnd = this.value; renderMilestones();" class="px-3 py-1 border border-gray-300 rounded">
                </div>
            </div>` : ''}
        </div>
        
        <!-- Summary Cards -->
        <div class="grid grid-cols-4 gap-4 mb-6">
            <div class="bg-white rounded-lg shadow-md p-4">
                <div class="flex items-center justify-between">
                    <div>
                        <p class="text-sm text-gray-600">Total Milestones</p>
                        <p class="text-sm text-gray-500">${milestoneDateRange === 'all' ? 'All Time' : milestoneDateRange === 'custom' ? 'Custom' : milestoneDateRange}</p>
                        ${hasActiveFilters ? '<p class="text-xs text-gray-400">(filtered)</p>' : ''}
                    </div>
                    <svg class="w-8 h-8 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"></path></svg>
                </div>
                <p class="text-3xl font-bold text-gray-800 mt-2">${allMilestones.length}</p>
            </div>
            <div class="bg-white rounded-lg shadow-md p-4">
                <div class="flex items-center justify-between">
                    <div>
                        <p class="text-sm text-gray-600">Completed</p>
                    </div>
                    <svg class="w-8 h-8 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
                </div>
                <p class="text-3xl font-bold text-green-600 mt-2">${completed} <span class="text-sm text-gray-500">(${completionRate}%)</span></p>
            </div>
            <div class="bg-white rounded-lg shadow-md p-4">
                <div class="flex items-center justify-between">
                    <div>
                        <p class="text-sm text-gray-600">At Risk</p>
                    </div>
                    <svg class="w-8 h-8 text-yellow-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"></path></svg>
                </div>
                <p class="text-3xl font-bold text-yellow-600 mt-2">${atRisk}</p>
            </div>
            <div class="bg-white rounded-lg shadow-md p-4">
                <div class="flex items-center justify-between">
                    <div>
                        <p class="text-sm text-gray-600">Overdue</p>
                        <p class="text-xs text-gray-400">Variance: <span class="${variance >= 0 ? 'text-green-600' : 'text-red-600'}">${variance >= 0 ? '+' : ''}${variance}</span></p>
                    </div>
                    <svg class="w-8 h-8 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
                </div>
                <p class="text-3xl font-bold text-red-600 mt-2">${overdue}</p>
            </div>
        </div>
        
        <!-- Cumulative Milestone Chart -->
        <div class="bg-white rounded-lg shadow-md p-4 mb-4">
            <h3 class="text-lg font-semibold text-gray-800 mb-4">Cumulative Milestone Progress</h3>
            <div class="chart-container" style="height: 250px;"><canvas id="milestone-cumulative-chart"></canvas></div>
        </div>
        
        <!-- All Milestones List -->
        <div class="bg-white rounded-lg shadow-md p-4">
            <h3 class="text-lg font-semibold text-gray-800 mb-4">All Milestones</h3>
            <div class="space-y-2" id="all-milestones-list"></div>
        </div>
    `;
    
    // Render milestones list
    const list = document.getElementById('all-milestones-list');
    const sorted = allMilestones.sort((a, b) => new Date(a.plannedDate) - new Date(b.plannedDate));
    
    if (sorted.length === 0) {
        list.innerHTML = '<p class="text-gray-500 text-center py-6">No milestones found</p>';
    } else {
        list.innerHTML = sorted.map(m => {
            const isOverdue = m.status !== 'completed' && new Date(m.plannedDate) < new Date();
            const bgClass = m.status === 'completed' ? 'bg-green-50 border-green-200' : (m.status === 'at-risk' || isOverdue) ? 'bg-yellow-50 border-yellow-200' : 'bg-gray-50 border-gray-200';
            
            // Build action buttons based on status
            let actionButtons = '';
            if (m.status !== 'completed') {
                actionButtons = `
                    <div class="flex items-center space-x-2">
                        ${m.status !== 'at-risk' ? `<button onclick="updateMilestoneStatusFromTab(${m.id}, ${m.projectId}, 'at-risk')" class="px-3 py-1 text-xs bg-yellow-100 text-yellow-800 rounded hover:bg-yellow-200">Mark At Risk</button>` : ''}
                        <button onclick="updateMilestoneStatusFromTab(${m.id}, ${m.projectId}, 'completed')" class="px-3 py-1 text-xs bg-green-100 text-green-800 rounded hover:bg-green-200">Complete</button>
                    </div>
                `;
            }
            
            return `
                <div class="p-3 rounded-lg border ${bgClass}">
                    <div class="flex items-center justify-between">
                        <div class="flex items-center space-x-3 flex-1">
                            ${m.status === 'completed' ? '<svg class="w-5 h-5 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>' : (m.status === 'at-risk' || isOverdue) ? '<svg class="w-5 h-5 text-yellow-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"></path></svg>' : '<svg class="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>'}
                            <div class="flex-1">
                                <span class="font-medium text-gray-800">${m.name}</span>
                                <p class="text-sm text-gray-600">
                                    ${m.projectName} • Planned: ${m.plannedDate}
                                    ${m.actualDate ? ` • Completed: ${m.actualDate}` : ''}
                                    ${isOverdue && !m.actualDate ? ' • <span class="text-red-600 font-medium">OVERDUE</span>' : ''}
                                </p>
                            </div>
                        </div>
                        ${actionButtons}
                    </div>
                </div>
            `;
        }).join('');

    }
    
    // Render cumulative chart
    renderMilestoneCumulativeChart(allMilestones, dateRange);
}

function getMilestoneDateRange() {
    const currentYear = new Date().getFullYear();
    if (milestoneDateRange === 'custom') {
        return {
            start: milestoneCustomStart ? new Date(milestoneCustomStart + 'T00:00:00') : new Date(`${currentYear}-01-01T00:00:00`),
            end: milestoneCustomEnd ? new Date(milestoneCustomEnd + 'T23:59:59') : new Date(`${currentYear}-12-31T23:59:59`)
        };
    }
    if (milestoneDateRange === 'all') {
        return {
            start: new Date(`${currentYear - 1}-01-01T00:00:00`),
            end: new Date(`${currentYear + 4}-12-31T23:59:59`)
        };
    }
    const year = parseInt(milestoneDateRange);
    return {
        start: new Date(`${year}-01-01T00:00:00`),
        end: new Date(`${year}-12-31T23:59:59`)
    };
}

function setMilestoneDateRange(range) {
    milestoneDateRange = range;
    renderMilestones();
}

function renderMilestoneCumulativeChart(milestones, dateRange) {
    const ctx = document.getElementById('milestone-cumulative-chart');
    if (!ctx) return;
    
    // Destroy previous chart instance
    if (milestoneCumulativeChartInstance) {
        milestoneCumulativeChartInstance.destroy();
    }
    
    // Generate months for the date range
    const months = [];
    const start = new Date(dateRange.start);
    const end = new Date(dateRange.end);
    for (let d = new Date(start); d <= end; d.setMonth(d.getMonth() + 1)) {
        months.push(d.toISOString().slice(0, 7));
    }
    
    // Calculate cumulative data
    const cumulativeData = months.map(month => {
        const monthEnd = month + '-31';
        const plannedByMonth = milestones.filter(m => m.plannedDate <= monthEnd).length;
        const completedByMonth = milestones.filter(m => m.actualDate && m.actualDate <= monthEnd).length;
        return { month, planned: plannedByMonth, actual: completedByMonth };
    });
    
    milestoneCumulativeChartInstance = new Chart(ctx, {
        type: 'line',
        data: {
            labels: cumulativeData.map(d => d.month),
            datasets: [{
                label: 'Planned (Cumulative)',
                data: cumulativeData.map(d => d.planned),
                borderColor: 'rgba(59, 130, 246, 1)',
                backgroundColor: 'rgba(59, 130, 246, 0.1)',
                fill: true,
                tension: 0.3
            }, {
                label: 'Completed (Cumulative)',
                data: cumulativeData.map(d => d.actual),
                borderColor: 'rgba(16, 185, 129, 1)',
                backgroundColor: 'rgba(16, 185, 129, 0.1)',
                fill: true,
                tension: 0.3
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                y: { beginAtZero: true, title: { display: true, text: 'Milestones' } }
            },
            plugins: { legend: { display: true } }
        }
    });
}

// ============================================================================
// Resources Tab
// ============================================================================

function renderResources() {
    const container = document.getElementById('content-resources');
    
    // Initialize selected engineers if empty (first time rendering Resources tab)
    if (selectedEngineers.size === 0) {
        selectedEngineers = new Set(engineers.map(e => e.name));
    }
    
    const capacityData = engineers.map(eng => {
        const nonProjectTotal = eng.nonProjectTime.reduce((sum, item) => sum + item.hours, 0);
        const taskHours = projects
            .filter(p => !['Planned', 'Completed', 'Cancelled'].includes(p.status))
            .flatMap(p => p.tasks)
            .filter(t => t.engineer === eng.name)
            .reduce((sum, t) => sum + t.hoursPerWeek, 0);

        // Include milestone hours for current week
        const now = new Date();
        const weekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const weekEnd = new Date(weekStart);
        weekEnd.setDate(weekEnd.getDate() + 7);
        const milestoneHours = getMilestoneHoursForEngineer(eng.name, weekStart, weekEnd);
        const issueHours = getPlantIssueHoursForEngineer(eng.name, weekStart, weekEnd);

        const projectHours = taskHours + milestoneHours + issueHours;
        const available = eng.totalHours - nonProjectTotal - projectHours;
        const utilization = Math.round(((eng.totalHours - available) / eng.totalHours) * 100);
        return { ...eng, nonProjectTotal, projectHours, available, utilization };
    });
    
    // Calculate summary metrics
    const totalCapacity = engineers.reduce((sum, e) => sum + e.totalHours, 0);
    const totalAvailable = capacityData.reduce((sum, e) => sum + e.available, 0);
    const avgUtilization = capacityData.length > 0 
        ? Math.round(capacityData.reduce((sum, e) => sum + e.utilization, 0) / capacityData.length) 
        : 0;
    const overloadedCount = capacityData.filter(e => e.utilization > 100).length;
    
    // Year options for date range selector
    const currentYear = new Date().getFullYear();
    const yearOptions = [currentYear - 1, currentYear, currentYear + 1, currentYear + 2, currentYear + 3, currentYear + 4];
    
    container.innerHTML = `
        <div class="flex justify-between items-center mb-4">
            <h2 class="text-2xl font-bold text-gray-800">Resource Management</h2>
            <button onclick="openEngineerModal()" class="flex items-center space-x-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4"></path></svg>
                <span>Add Engineer</span>
            </button>
        </div>
        
        <!-- Summary Cards -->
        <div class="grid grid-cols-3 gap-4 mb-6">
            <div class="bg-white rounded-lg shadow-md p-4">
                <div class="flex items-center justify-between">
                    <p class="text-sm text-gray-600">Team Capacity</p>
                    <svg class="w-8 h-8 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"></path>
                    </svg>
                </div>
                <p class="text-3xl font-bold text-gray-800 mt-2">${totalCapacity}h</p>
                <p class="text-sm text-gray-500 mt-1">${totalAvailable}h available</p>
            </div>
            <div class="bg-white rounded-lg shadow-md p-4">
                <div class="flex items-center justify-between">
                    <p class="text-sm text-gray-600">Avg Utilization</p>
                    <svg class="w-8 h-8 text-purple-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6"></path>
                    </svg>
                </div>
                <p class="text-3xl font-bold text-gray-800 mt-2">${avgUtilization}%</p>
                <p class="text-sm text-gray-500 mt-1">Across team</p>
            </div>
            <div class="bg-white rounded-lg shadow-md p-4">
                <div class="flex items-center justify-between">
                    <p class="text-sm text-gray-600">Overloaded</p>
                    <svg class="w-8 h-8 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"></path>
                    </svg>
                </div>
                <p class="text-3xl font-bold text-gray-800 mt-2">${overloadedCount}</p>
                <p class="text-sm text-gray-500 mt-1">Engineer${overloadedCount !== 1 ? 's' : ''}</p>
            </div>
            </div>
        </div>
        
        <!-- Date Range Selector for Capacity Charts -->
        <div class="bg-white rounded-lg shadow-md p-4 mb-4">
            <div class="flex items-center space-x-4 mb-2">
                <svg class="w-5 h-5 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"></path></svg>
                <span class="font-medium text-gray-700">Capacity Timeline:</span>
            </div>
            <div class="flex items-center space-x-2 flex-wrap gap-2">
                ${yearOptions.map(year => `
                    <button onclick="setResourceDateRange('${year}')" class="px-3 py-1 rounded ${resourceDateRange === String(year) ? 'bg-blue-600 text-white' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}">${year}</button>
                `).join('')}
                <button onclick="setResourceDateRange('all')" class="px-3 py-1 rounded ${resourceDateRange === 'all' ? 'bg-blue-600 text-white' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}">All Time</button>
                <button onclick="setResourceDateRange('custom')" class="px-3 py-1 rounded ${resourceDateRange === 'custom' ? 'bg-blue-600 text-white' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}">Custom</button>
            </div>
            ${resourceDateRange === 'custom' ? `
            <div class="mt-3 flex items-center space-x-4">
                <div>
                    <label class="block text-sm text-gray-600 mb-1">Start Date</label>
                    <input type="date" id="resource-custom-start" value="${resourceCustomStart}" onchange="resourceCustomStart = this.value; renderResources();" class="px-3 py-1 border border-gray-300 rounded">
                </div>
                <div>
                    <label class="block text-sm text-gray-600 mb-1">End Date</label>
                    <input type="date" id="resource-custom-end" value="${resourceCustomEnd}" onchange="resourceCustomEnd = this.value; renderResources();" class="px-3 py-1 border border-gray-300 rounded">
                </div>
            </div>` : ''}
        </div>
        
        <!-- Current Week Capacity Chart -->
        <div class="bg-white rounded-lg shadow-md p-4 mb-4">
            <h3 class="text-lg font-semibold text-gray-800 mb-4">Current Week Capacity</h3>
            <div class="chart-container"><canvas id="current-capacity-chart"></canvas></div>
        </div>
        
        <!-- Team Capacity Over Time Chart -->
        <div class="bg-white rounded-lg shadow-md p-4 mb-4">
            <h3 class="text-lg font-semibold text-gray-800 mb-4">Team Capacity Allocation Over Time - ${resourceDateRange === 'all' ? 'All Years' : resourceDateRange === 'custom' ? 'Custom Range' : resourceDateRange}</h3>
            <div class="chart-container"><canvas id="team-capacity-chart"></canvas></div>
        </div>
        
        <!-- Individual Utilization Trends Chart -->
        <div class="bg-white rounded-lg shadow-md p-4 mb-4">
            <h3 class="text-lg font-semibold text-gray-800 mb-3">Individual Capacity Utilization Trends - ${resourceDateRange === 'all' ? 'All Years' : resourceDateRange === 'custom' ? 'Custom Range' : resourceDateRange}</h3>
            
            <!-- View Mode Toggle -->
            <div class="flex items-center space-x-2 mb-3">
                <span class="text-sm text-gray-600 mr-2">View:</span>
                <button onclick="setCapacityViewMode('all')" class="px-3 py-1 rounded text-sm ${capacityViewMode === 'all' ? 'bg-blue-600 text-white' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}">
                    View All
                </button>
                <button onclick="setCapacityViewMode('individual')" class="px-3 py-1 rounded text-sm ${capacityViewMode === 'individual' ? 'bg-blue-600 text-white' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}">
                    View Individual
                </button>
            </div>
            
            <!-- Custom Legend -->
            <div id="capacity-legend" class="flex flex-wrap gap-2 mb-4">
                ${engineers.map((eng, idx) => {
                    const isSelected = selectedEngineers.has(eng.name);
                    const colors = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#06b6d4', '#f97316', '#84cc16'];
                    const color = colors[idx % colors.length];
                    return `
                        <button 
                            onclick="toggleEngineer('${eng.name}')" 
                            class="flex items-center space-x-1 px-2 py-1 rounded text-sm transition ${isSelected ? 'opacity-100' : 'opacity-40'} ${!isSelected ? 'line-through' : ''} hover:bg-gray-100">
                            <span class="inline-block w-3 h-3 rounded-full" style="background-color: ${color}"></span>
                            <span>${eng.name}</span>
                        </button>
                    `;
                }).join('')}
            </div>
            
            <div class="chart-container"><canvas id="individual-trends-chart"></canvas></div>
        </div>
        
        <!-- Monthly Breakdown Table -->
        <div class="bg-white rounded-lg shadow-md p-4 mb-4">
            <h3 class="text-lg font-semibold text-gray-800 mb-4">Monthly Breakdown by Engineer - ${resourceDateRange === 'all' ? 'All Years' : resourceDateRange === 'custom' ? 'Custom Range' : resourceDateRange}</h3>
            <div class="overflow-x-auto">
                <table class="min-w-full text-sm">
                    <thead>
                        <tr class="border-b border-gray-300">
                            <th class="text-left p-2 font-semibold">Engineer</th>
                            ${Array.from({length: 12}, (_, i) => {
                                const month = new Date(new Date().getFullYear(), i, 1).toLocaleDateString('en-US', { year: 'numeric', month: '2-digit' });
                                return `<th class="text-center p-2 font-semibold whitespace-nowrap">${month}</th>`;
                            }).join('')}
                        </tr>
                    </thead>
                    <tbody id="monthly-breakdown-tbody">
                    </tbody>
                </table>
            </div>
            <p class="text-xs text-gray-500 mt-3">P = Project hours, NP = Non-Project hours, A = Available hours</p>
        </div>
        
        <div class="grid grid-cols-2 gap-4">
            ${capacityData.map(eng => `
                <div class="bg-white rounded-lg shadow-md p-4">
                    <div class="flex justify-between items-start mb-3">
                        <div>
                            <h3 class="text-lg font-semibold text-gray-800">${eng.name}</h3>
                            <p class="text-sm text-gray-600">${eng.role || ''}</p>
                        </div>
                        <button onclick="openEngineerModal(${eng.id})" class="p-2 text-gray-600 hover:bg-gray-100 rounded">
                            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"></path></svg>
                        </button>
                    </div>
                    <div class="mb-3">
                        <div class="flex justify-between text-sm mb-1">
                            <span>Utilization</span>
                            <span class="font-medium ${eng.utilization > 100 ? 'text-red-600' : eng.utilization > 85 ? 'text-yellow-600' : 'text-green-600'}">${eng.utilization}%</span>
                        </div>
                        <div class="w-full bg-gray-200 rounded-full h-4 flex overflow-hidden">
                            <div class="bg-gray-400 h-4" style="width: ${(eng.nonProjectTotal / eng.totalHours) * 100}%"></div>
                            <div class="bg-blue-600 h-4" style="width: ${(eng.projectHours / eng.totalHours) * 100}%"></div>
                            <div class="bg-green-500 h-4" style="width: ${Math.max(0, eng.available) / eng.totalHours * 100}%"></div>
                        </div>
                        <div class="flex justify-between text-xs text-gray-500 mt-1">
                            <span>Non-Project: ${eng.nonProjectTotal}h</span>
                            <span>Projects: ${eng.projectHours}h</span>
                            <span>Available: ${Math.max(0, eng.available)}h</span>
                        </div>
                    </div>
                    <div class="text-sm">
                        <p class="font-medium text-gray-700 mb-1">Non-Project Allocations:</p>
                        ${eng.nonProjectTime.map(npt => `<span class="inline-block px-2 py-1 bg-gray-100 rounded text-xs mr-1 mb-1">${npt.type}: ${npt.hours}h</span>`).join('') || '<span class="text-gray-500">None</span>'}
                    </div>
                </div>
            `).join('')}
        </div>
    `;
    
    // Render the charts after DOM is updated
    setTimeout(() => {
        renderCurrentCapacityChart();
        renderTeamCapacityOverTime();
        renderIndividualTrendsChart();
        renderMonthlyBreakdownTable();
    }, 0);
}

let currentCapacityChartInstance = null;
let teamCapacityChartInstance = null;
let individualTrendsChartInstance = null;

// Helper function to calculate milestone hours for an engineer in a given date range
function getMilestoneHoursForEngineer(engineerName, startDate, endDate) {
    let totalMilestoneHours = 0;
    // Track which projects have already contributed milestone hours to avoid double-counting
    const projectMilestonesCounted = new Set();

    projects.forEach(project => {
        // Skip completed/cancelled projects
        if (['Completed', 'Cancelled'].includes(project.status)) return;
        // Skip if this project already has a milestone counted for this date range
        if (projectMilestonesCounted.has(project.id)) return;

        // Check milestones with assignments that overlap the date range
        project.milestones.forEach(milestone => {
            // Skip if this project already has a milestone counted
            if (projectMilestonesCounted.has(project.id)) return;

            // Skip milestones without date ranges
            if (!milestone.startDate || !milestone.endDate) return;

            const mStart = new Date(milestone.startDate);
            const mEnd = new Date(milestone.endDate);

            // Check if milestone overlaps with the given date range
            if (mStart <= endDate && mEnd >= startDate) {
                // Look for this engineer's assignment to this milestone
                const assignments = milestone.assignments || [];
                const assignment = assignments.find(a => a.engineer === engineerName);

                if (assignment) {
                    totalMilestoneHours += assignment.hoursPerWeek;
                    // Mark this project as having contributed milestone hours
                    projectMilestonesCounted.add(project.id);
                }
            }
        });
    });

    return totalMilestoneHours;
}

// Helper function to calculate plant issue hours for an engineer in a given date range
function getPlantIssueHoursForEngineer(engineerName, startDate, endDate) {
    let totalIssueHours = 0;

    plantIssues.forEach(issue => {
        // Skip issues without start date
        if (!issue.startDate) return;

        // Parse dates and normalize to local time to avoid timezone issues
        const iStartParts = issue.startDate.split('-');
        const iStart = new Date(iStartParts[0], iStartParts[1] - 1, iStartParts[2]);

        // For closed issues, use actual_end_date; otherwise use target or far future
        let iEnd;
        if (issue.status === 'Closed' && issue.actualEndDate) {
            const endParts = issue.actualEndDate.split('-');
            iEnd = new Date(endParts[0], endParts[1] - 1, endParts[2], 23, 59, 59);
        } else if (issue.actualEndDate) {
            const endParts = issue.actualEndDate.split('-');
            iEnd = new Date(endParts[0], endParts[1] - 1, endParts[2], 23, 59, 59);
        } else if (issue.targetEndDate) {
            const endParts = issue.targetEndDate.split('-');
            iEnd = new Date(endParts[0], endParts[1] - 1, endParts[2], 23, 59, 59);
        } else {
            iEnd = new Date(new Date().getFullYear() + 1, 11, 31, 23, 59, 59);
        }

        // Check if issue overlaps with the given date range
        if (iStart <= endDate && iEnd >= startDate) {
            // Look for this engineer's assignment to this issue
            const assignments = issue.assignments || [];
            const assignment = assignments.find(a => a.engineer === engineerName);

            if (assignment) {
                totalIssueHours += assignment.hoursPerWeek;
            }
        }
    });

    return totalIssueHours;
}

function renderCurrentCapacityChart() {
    const ctx = document.getElementById('current-capacity-chart');
    if (!ctx) return;
    
    if (currentCapacityChartInstance) {
        currentCapacityChartInstance.destroy();
    }
    
    const capacityData = engineers.map(eng => {
        const nonProjectTotal = eng.nonProjectTime.reduce((sum, item) => sum + item.hours, 0);
        const projectHours = projects
            .filter(p => !['Planned', 'Completed', 'Cancelled'].includes(p.status))
            .flatMap(p => p.tasks)
            .filter(t => t.engineer === eng.name)
            .reduce((sum, t) => sum + t.hoursPerWeek, 0);
        
        // Add milestone hours for current week (use a wide range to capture all current milestones)
        const now = new Date();
        const weekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const weekEnd = new Date(weekStart);
        weekEnd.setDate(weekEnd.getDate() + 7);
        const milestoneHours = getMilestoneHoursForEngineer(eng.name, weekStart, weekEnd);
        const issueHours = getPlantIssueHoursForEngineer(eng.name, weekStart, weekEnd);

        const totalProjectHours = projectHours + milestoneHours + issueHours;
        const available = eng.totalHours - nonProjectTotal - totalProjectHours;
        
        return {
            name: eng.name,
            nonProject: nonProjectTotal,
            project: totalProjectHours,
            available: Math.max(0, available)
        };
    });
    
    currentCapacityChartInstance = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: capacityData.map(e => e.name),
            datasets: [
                {
                    label: 'Non-Project Time',
                    data: capacityData.map(e => e.nonProject),
                    backgroundColor: '#94a3b8'
                },
                {
                    label: 'Project Work',
                    data: capacityData.map(e => e.project),
                    backgroundColor: '#3b82f6'
                },
                {
                    label: 'Available',
                    data: capacityData.map(e => e.available),
                    backgroundColor: '#10b981'
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                x: { stacked: true },
                y: {
                    stacked: true,
                    title: { display: true, text: 'Hours/Week' }
                }
            }
        }
    });
}

function renderTeamCapacityOverTime() {
    const ctx = document.getElementById('team-capacity-chart');
    if (!ctx) return;
    
    if (teamCapacityChartInstance) {
        teamCapacityChartInstance.destroy();
    }
    
    // Calculate date range based on resourceDateRange
    const currentYear = new Date().getFullYear();
    let startYear, endYear;
    
    if (resourceDateRange === 'all') {
        startYear = currentYear - 1;
        endYear = currentYear + 4;
    } else if (resourceDateRange === 'custom') {
        if (!resourceCustomStart || !resourceCustomEnd) {
            // Default to current year if custom dates not set
            startYear = endYear = currentYear;
        } else {
            startYear = new Date(resourceCustomStart).getFullYear();
            endYear = new Date(resourceCustomEnd).getFullYear();
        }
    } else {
        // Specific year selected
        startYear = endYear = parseInt(resourceDateRange);
    }
    
    const monthlyData = [];
    
    // Generate data for all months in the selected year range
    for (let year = startYear; year <= endYear; year++) {
        for (let month = 0; month < 12; month++) {
            const monthStart = new Date(year, month, 1);
            const monthEnd = new Date(year, month + 1, 0);
            const monthKey = monthStart.toLocaleDateString('en-US', { year: 'numeric', month: '2-digit' });
            
            let totalNonProject = 0;
            let totalProject = 0;
            let totalCapacity = 0;
            
            engineers.forEach(eng => {
                const nonProject = eng.nonProjectTime.reduce((sum, item) => sum + item.hours, 0);
                const projectHours = projects
                    .filter(p => {
                        const pStart = new Date(p.startDate);
                        const pEnd = new Date(p.endDate);
                        return pStart <= monthEnd && pEnd >= monthStart;
                    })
                    .flatMap(p => p.tasks)
                    .filter(t => t.engineer === eng.name)
                    .reduce((sum, t) => sum + t.hoursPerWeek, 0);
                
                // Add milestone hours for this month
                const milestoneHours = getMilestoneHoursForEngineer(eng.name, monthStart, monthEnd);
                const issueHours = getPlantIssueHoursForEngineer(eng.name, monthStart, monthEnd);

                totalNonProject += nonProject;
                totalProject += projectHours + milestoneHours + issueHours;
                totalCapacity += eng.totalHours;
            });
            
            const available = totalCapacity - totalNonProject - totalProject;
            
            monthlyData.push({
                month: monthKey,
                nonProject: totalNonProject,
                project: totalProject,
                available: Math.max(0, available)
            });
        }
    }
    
    teamCapacityChartInstance = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: monthlyData.map(m => m.month),
            datasets: [
                {
                    label: 'Non-Project Time',
                    data: monthlyData.map(m => m.nonProject),
                    backgroundColor: '#94a3b8'
                },
                {
                    label: 'Project Work',
                    data: monthlyData.map(m => m.project),
                    backgroundColor: '#3b82f6'
                },
                {
                    label: 'Available',
                    data: monthlyData.map(m => m.available),
                    backgroundColor: '#10b981'
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                x: { 
                    stacked: true,
                    ticks: { maxRotation: 45, minRotation: 45 }
                },
                y: {
                    stacked: true,
                    title: { display: true, text: 'Hours/Week' }
                }
            }
        }
    });
}

// Individual Capacity Chart - View Mode State
let capacityViewMode = 'all'; // 'all' or 'individual'
let selectedEngineers = new Set();

function setCapacityViewMode(mode) {
    capacityViewMode = mode;
    if (mode === 'all') {
        // Select all engineers
        selectedEngineers = new Set(engineers.map(e => e.name));
    } else if (mode === 'individual' && selectedEngineers.size === 0) {
        // Select first engineer if none selected
        if (engineers.length > 0) {
            selectedEngineers = new Set([engineers[0].name]);
        }
    }
    renderIndividualTrendsChart();
}

function toggleEngineer(name) {
    if (capacityViewMode === 'individual') {
        // Individual mode: select only this engineer
        selectedEngineers.clear();
        selectedEngineers.add(name);
    } else {
        // View all mode: toggle this engineer
        if (selectedEngineers.has(name)) {
            selectedEngineers.delete(name);
        } else {
            selectedEngineers.add(name);
        }
    }
    renderIndividualTrendsChart();
}

function renderIndividualTrendsChart() {
    const ctx = document.getElementById('individual-trends-chart');
    if (!ctx) return;

    // Update the legend to reflect current selection state
    const legendContainer = document.getElementById('capacity-legend');
    if (legendContainer) {
        const colors = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#06b6d4', '#f97316', '#84cc16'];
        legendContainer.innerHTML = engineers.map((eng, idx) => {
            const isSelected = selectedEngineers.has(eng.name);
            const color = colors[idx % colors.length];
            return `
                <button
                    onclick="toggleEngineer('${eng.name}')"
                    class="flex items-center space-x-1 px-2 py-1 rounded text-sm transition ${isSelected ? 'opacity-100' : 'opacity-40'} ${!isSelected ? 'line-through' : ''} hover:bg-gray-100">
                    <span class="inline-block w-3 h-3 rounded-full" style="background-color: ${color}"></span>
                    <span>${eng.name}</span>
                </button>
            `;
        }).join('');
    }

    if (individualTrendsChartInstance) {
        individualTrendsChartInstance.destroy();
    }
    
    // Calculate date range based on resourceDateRange
    const currentYear = new Date().getFullYear();
    let startDate, endDate;

    if (resourceDateRange === 'all') {
        startDate = new Date(currentYear - 1, 0, 1);
        endDate = new Date(currentYear + 4, 11, 31);
    } else if (resourceDateRange === 'custom') {
        if (!resourceCustomStart || !resourceCustomEnd) {
            startDate = new Date(currentYear, 0, 1);
            endDate = new Date(currentYear, 11, 31);
        } else {
            startDate = new Date(resourceCustomStart);
            endDate = new Date(resourceCustomEnd);
        }
    } else {
        const year = parseInt(resourceDateRange);
        startDate = new Date(year, 0, 1);
        endDate = new Date(year, 11, 31);
    }

    // Generate weeks for data granularity, but track month changes for labels
    const weeks = [];
    // Start from the Monday of the week containing startDate
    let currentWeekStart = new Date(startDate);
    const dayOfWeek = currentWeekStart.getDay();
    const daysToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    currentWeekStart.setDate(currentWeekStart.getDate() - daysToMonday);

    let lastMonth = -1;
    while (currentWeekStart <= endDate) {
        const weekEnd = new Date(currentWeekStart);
        weekEnd.setDate(weekEnd.getDate() + 6);

        // Only show label when entering a new month
        const currentMonth = currentWeekStart.getMonth();
        const currentYr = currentWeekStart.getFullYear();
        let label = '';
        if (currentMonth !== lastMonth) {
            label = currentWeekStart.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
            lastMonth = currentMonth;
        }

        weeks.push({
            start: new Date(currentWeekStart),
            end: weekEnd,
            label: label
        });

        currentWeekStart.setDate(currentWeekStart.getDate() + 7);
    }

    // Initialize selected engineers if empty
    if (selectedEngineers.size === 0) {
        selectedEngineers = new Set(engineers.map(e => e.name));
    }

    const engineerColors = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#06b6d4', '#f97316', '#84cc16'];

    // Store project details for tooltip access
    const weekProjectDetails = {};

    const datasets = engineers.map((eng, idx) => {
        const baseColor = engineerColors[idx % engineerColors.length];
        const isSelected = selectedEngineers.has(eng.name);

        const data = weeks.map((week, weekIdx) => {
            const nonProject = eng.nonProjectTime.reduce((sum, item) => sum + item.hours, 0);

            // Track projects contributing to this engineer's utilization
            const contributingProjects = [];

            const projectHours = projects
                .filter(p => !['Completed', 'Cancelled'].includes(p.status))
                .filter(p => {
                    const pStart = new Date(p.startDate);
                    const pEnd = new Date(p.endDate);
                    return pStart <= week.end && pEnd >= week.start;
                })
                .reduce((sum, p) => {
                    const taskHours = p.tasks
                        .filter(t => t.engineer === eng.name)
                        .reduce((tSum, t) => tSum + t.hoursPerWeek, 0);
                    if (taskHours > 0) {
                        contributingProjects.push({ name: p.name, hours: taskHours, type: 'task' });
                    }
                    return sum + taskHours;
                }, 0);

            // Add milestone hours for this week and track contributing projects
            // Track which projects have already contributed milestone hours this week to avoid double-counting
            let milestoneHours = 0;
            const projectMilestonesCounted = new Set();
            projects.forEach(project => {
                // Skip completed/cancelled projects
                if (['Completed', 'Cancelled'].includes(project.status)) return;
                // Skip if this project already has a milestone counted for this week
                if (projectMilestonesCounted.has(project.id)) return;

                project.milestones.forEach(milestone => {
                    // Skip if this project already has a milestone counted for this week
                    if (projectMilestonesCounted.has(project.id)) return;

                    if (!milestone.startDate || !milestone.endDate) return;
                    const mStart = new Date(milestone.startDate);
                    const mEnd = new Date(milestone.endDate);
                    if (mStart <= week.end && mEnd >= week.start) {
                        const assignments = milestone.assignments || [];
                        const assignment = assignments.find(a => a.engineer === eng.name);
                        if (assignment) {
                            milestoneHours += assignment.hoursPerWeek;
                            contributingProjects.push({
                                name: project.name,
                                milestone: milestone.name,
                                hours: assignment.hoursPerWeek,
                                type: 'milestone'
                            });
                            // Mark this project as having contributed milestone hours for this week
                            projectMilestonesCounted.add(project.id);
                        }
                    }
                });
            });

            // Add plant issue hours for this week
            let issueHours = 0;
            plantIssues.forEach(issue => {
                if (issue.status === 'Closed') return;
                if (!issue.startDate) return;
                const iStart = new Date(issue.startDate);
                const iEnd = issue.actualEndDate ? new Date(issue.actualEndDate) :
                             issue.targetEndDate ? new Date(issue.targetEndDate) :
                             new Date(new Date().getFullYear() + 1, 11, 31);
                if (iStart <= week.end && iEnd >= week.start) {
                    const assignments = issue.assignments || [];
                    const assignment = assignments.find(a => a.engineer === eng.name);
                    if (assignment) {
                        issueHours += assignment.hoursPerWeek;
                        contributingProjects.push({
                            name: issue.title,
                            hours: assignment.hoursPerWeek,
                            type: 'issue'
                        });
                    }
                }
            });

            const utilization = ((nonProject + projectHours + milestoneHours + issueHours) / eng.totalHours) * 100;

            // Store project details for this data point
            const key = `${eng.name}-${weekIdx}`;
            weekProjectDetails[key] = {
                utilization: Math.round(utilization),
                nonProject: nonProject,
                projectHours: projectHours,
                milestoneHours: milestoneHours,
                issueHours: issueHours,
                projects: contributingProjects
            };

            return Math.round(utilization);
        });

        return {
            label: eng.name,
            data: data,
            borderColor: isSelected ? baseColor : baseColor + '40',
            backgroundColor: isSelected ? baseColor + '33' : baseColor + '10',
            borderWidth: isSelected ? 2 : 1,
            tension: 0.1,
            hidden: !isSelected && capacityViewMode === 'individual'
        };
    });

    // Store for tooltip access
    window.weekProjectDetails = weekProjectDetails;

    const weekLabels = weeks.map(w => w.label);

    individualTrendsChartInstance = new Chart(ctx, {
        type: 'line',
        data: {
            labels: weekLabels,
            datasets: datasets
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                x: {
                    ticks: {
                        maxRotation: 45,
                        minRotation: 45,
                        autoSkip: false
                    },
                    grid: {
                        color: (context) => {
                            // Bold line at month boundaries (where label exists)
                            return weekLabels[context.index] ? 'rgba(0, 0, 0, 0.3)' : 'rgba(0, 0, 0, 0.05)';
                        },
                        lineWidth: (context) => {
                            return weekLabels[context.index] ? 2 : 1;
                        }
                    }
                },
                y: {
                    beginAtZero: true,
                    title: { display: true, text: 'Utilization %' }
                }
            },
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: function(context) {
                            const engineerName = context.dataset.label;
                            const weekIdx = context.dataIndex;
                            const key = `${engineerName}-${weekIdx}`;
                            const details = window.weekProjectDetails[key];

                            if (!details) {
                                return `${engineerName}: ${context.raw}%`;
                            }

                            const lines = [`${engineerName}: ${details.utilization}%`];

                            if (details.projects.length > 0) {
                                // Group by project name to consolidate tasks and milestones
                                const projectMap = {};
                                details.projects.forEach(p => {
                                    if (!projectMap[p.name]) {
                                        projectMap[p.name] = { hours: 0, milestones: [] };
                                    }
                                    projectMap[p.name].hours += p.hours;
                                    if (p.type === 'milestone' && p.milestone) {
                                        projectMap[p.name].milestones.push(p.milestone);
                                    }
                                });

                                lines.push('  Projects:');
                                Object.keys(projectMap).forEach(projName => {
                                    const info = projectMap[projName];
                                    let label = `    • ${projName} (${info.hours}h)`;
                                    if (info.milestones.length > 0) {
                                        label += ` [${info.milestones.join(', ')}]`;
                                    }
                                    lines.push(label);
                                });
                            } else {
                                lines.push('  No project work');
                            }

                            if (details.nonProject > 0) {
                                lines.push(`  Non-Project: ${details.nonProject}h`);
                            }

                            return lines;
                        }
                    }
                }
            }
        }
    });
}

function renderMonthlyBreakdownTable() {
    const tbody = document.getElementById('monthly-breakdown-tbody');
    if (!tbody) return;
    
    // Calculate date range based on resourceDateRange
    const currentYear = new Date().getFullYear();
    let startYear, endYear;
    
    if (resourceDateRange === 'all') {
        startYear = currentYear - 1;
        endYear = currentYear + 4;
    } else if (resourceDateRange === 'custom') {
        if (!resourceCustomStart || !resourceCustomEnd) {
            startYear = endYear = currentYear;
        } else {
            startYear = new Date(resourceCustomStart).getFullYear();
            endYear = new Date(resourceCustomEnd).getFullYear();
        }
    } else {
        startYear = endYear = parseInt(resourceDateRange);
    }
    
    const rows = engineers.map(eng => {
        const cells = [];
        
        for (let year = startYear; year <= endYear; year++) {
            for (let month = 0; month < 12; month++) {
                const monthStart = new Date(year, month, 1);
                const monthEnd = new Date(year, month + 1, 0);
            
            const nonProject = eng.nonProjectTime.reduce((sum, item) => sum + item.hours, 0);
            const projectHours = projects
                .filter(p => !['Completed', 'Cancelled'].includes(p.status))
                .filter(p => {
                    const pStart = new Date(p.startDate);
                    const pEnd = new Date(p.endDate);
                    return pStart <= monthEnd && pEnd >= monthStart;
                })
                .flatMap(p => p.tasks)
                .filter(t => t.engineer === eng.name)
                .reduce((sum, t) => sum + t.hoursPerWeek, 0);

            // Add milestone hours
            const milestoneHours = getMilestoneHoursForEngineer(eng.name, monthStart, monthEnd);
            const issueHours = getPlantIssueHoursForEngineer(eng.name, monthStart, monthEnd);

            const available = eng.totalHours - nonProject - projectHours - milestoneHours - issueHours;
            const utilization = Math.round(((nonProject + projectHours + milestoneHours + issueHours) / eng.totalHours) * 100);

            const utilizationColor = utilization > 100 ? 'text-red-600' :
                                      utilization > 85 ? 'text-yellow-600' :
                                      'text-green-600';

                const totalProjectHours = projectHours + milestoneHours;
                cells.push(`
                    <td class="p-2 text-center">
                        <div class="text-xs">
                            <div class="text-gray-600">P:${totalProjectHours}</div>
                            <div class="text-gray-600">T:${issueHours}</div>
                            <div class="text-gray-600">NP:${nonProject}</div>
                            <div class="text-gray-600">A:${available}</div>
                            <div class="font-semibold mt-1 ${utilizationColor}">${utilization}%</div>
                        </div>
                    </td>
                `);
            }
        }
        
        return `
            <tr class="border-b border-gray-200 hover:bg-gray-50">
                <td class="p-2 font-medium text-gray-800 whitespace-nowrap">${eng.name}</td>
                ${cells.join('')}
            </tr>
        `;
    });
    
    // Add team totals row
    const totalCells = [];
    for (let year = startYear; year <= endYear; year++) {
        for (let month = 0; month < 12; month++) {
            const monthStart = new Date(year, month, 1);
            const monthEnd = new Date(year, month + 1, 0);
        
        let totalNonProject = 0;
        let totalProject = 0;
        let totalMilestone = 0;
        let totalIssue = 0;
        let totalCapacity = 0;

        engineers.forEach(eng => {
            const nonProject = eng.nonProjectTime.reduce((sum, item) => sum + item.hours, 0);
            const projectHours = projects
                .filter(p => !['Completed', 'Cancelled'].includes(p.status))
                .filter(p => {
                    const pStart = new Date(p.startDate);
                    const pEnd = new Date(p.endDate);
                    return pStart <= monthEnd && pEnd >= monthStart;
                })
                .flatMap(p => p.tasks)
                .filter(t => t.engineer === eng.name)
                .reduce((sum, t) => sum + t.hoursPerWeek, 0);
            const milestoneHours = getMilestoneHoursForEngineer(eng.name, monthStart, monthEnd);
            const issueHours = getPlantIssueHoursForEngineer(eng.name, monthStart, monthEnd);

            totalNonProject += nonProject;
            totalProject += projectHours;
            totalMilestone += milestoneHours;
            totalIssue += issueHours;
            totalCapacity += eng.totalHours;
        });

        const totalAvailable = totalCapacity - totalNonProject - totalProject - totalMilestone - totalIssue;
        const totalUtilization = Math.round(((totalNonProject + totalProject + totalMilestone + totalIssue) / totalCapacity) * 100);

        const utilizationColor = totalUtilization > 100 ? 'text-red-600' :
                                  totalUtilization > 85 ? 'text-yellow-600' :
                                  'text-green-600';

            const totalProjectCombined = totalProject + totalMilestone;
            totalCells.push(`
                <td class="p-2 text-center">
                    <div class="text-xs">
                        <div class="text-gray-700">P:${totalProjectCombined}</div>
                        <div class="text-gray-700">T:${totalIssue}</div>
                        <div class="text-gray-700">NP:${totalNonProject}</div>
                        <div class="text-gray-700">A:${totalAvailable}</div>
                        <div class="font-bold mt-1 ${utilizationColor}">${totalUtilization}%</div>
                    </div>
                </td>
            `);
        }
    }
    
    tbody.innerHTML = rows.join('') + `
        <tr class="border-t-2 border-gray-400 bg-gray-100 font-semibold">
            <td class="p-2">TEAM TOTAL</td>
            ${totalCells.join('')}
        </tr>
    `;
}

// ============================================================================
// Engineer Modal
// ============================================================================

let tempNonProjectTime = [];

function openEngineerModal(id = null) {
    const modal = document.getElementById('modal-engineer');
    const title = document.getElementById('modal-engineer-title');
    const deleteBtn = document.getElementById('btn-delete-engineer');
    
    if (id) {
        const eng = engineers.find(e => e.id === id);
        title.textContent = 'Edit Engineer';
        deleteBtn.classList.remove('hidden');
        document.getElementById('engineer-id').value = eng.id;
        document.getElementById('engineer-name').value = eng.name;
        document.getElementById('engineer-role').value = eng.role || '';
        document.getElementById('engineer-hours').value = eng.totalHours;
        tempNonProjectTime = [...eng.nonProjectTime];
    } else {
        title.textContent = 'New Engineer';
        deleteBtn.classList.add('hidden');
        document.getElementById('form-engineer').reset();
        document.getElementById('engineer-id').value = '';
        document.getElementById('engineer-hours').value = 40;
        tempNonProjectTime = [];
    }
    
    renderNonProjectTimeList();
    modal.classList.remove('hidden');
}

function renderNonProjectTimeList() {
    const list = document.getElementById('non-project-time-list');
    if (tempNonProjectTime.length === 0) {
        list.innerHTML = '<p class="text-gray-500 text-sm">No non-project time allocations</p>';
    } else {
        list.innerHTML = tempNonProjectTime.map((npt, idx) => `
            <div class="flex items-center justify-between p-2 bg-gray-50 rounded">
                <span>${npt.type}: ${npt.hours}h</span>
                <button type="button" onclick="removeNonProjectTime(${idx})" class="text-red-600 hover:text-red-800">×</button>
            </div>
        `).join('');
    }
}

function addNonProjectTime() {
    const type = document.getElementById('new-npt-type').value;
    const hours = parseInt(document.getElementById('new-npt-hours').value) || 0;
    if (!type || hours <= 0) return;
    tempNonProjectTime.push({ type, hours });
    renderNonProjectTimeList();
    document.getElementById('new-npt-type').value = '';
    document.getElementById('new-npt-hours').value = '';
}

function removeNonProjectTime(idx) {
    tempNonProjectTime.splice(idx, 1);
    renderNonProjectTimeList();
}

async function saveEngineer(e) {
    e.preventDefault();
    const id = document.getElementById('engineer-id').value;
    const data = {
        name: document.getElementById('engineer-name').value,
        role: document.getElementById('engineer-role').value,
        totalHours: parseInt(document.getElementById('engineer-hours').value) || 40
    };
    
    try {
        let engId = id;
        if (id) {
            await fetch(`${API}/api/engineers/${id}`, { method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(data) });
        } else {
            const res = await fetch(`${API}/api/engineers`, { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(data) });
            const newEng = await res.json();
            engId = newEng.id;
        }
        
        // Handle non-project time - delete all and re-add
        const eng = engineers.find(e => e.id == engId);
        if (eng) {
            for (const npt of eng.nonProjectTime) {
                const delRes = await fetch(`${API}/api/engineers/${engId}/non-project-time/${npt.id}`, { method: 'DELETE' });
                if (!delRes.ok) throw new Error('Failed to update non-project time');
            }
        }
        for (const npt of tempNonProjectTime) {
            const addRes = await fetch(`${API}/api/engineers/${engId}/non-project-time`, { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(npt) });
            if (!addRes.ok) throw new Error('Failed to update non-project time');
        }
        
        closeModal('engineer');
        await loadData();
        showToast('Engineer saved successfully', 'success');
    } catch (err) {
        showToast('Failed to save engineer', 'error');
    }
}

async function deleteEngineer() {
    const id = document.getElementById('engineer-id').value;
    if (!confirm('Delete this engineer? This will also remove all their project assignments.')) return;
    
    try {
        await fetch(`${API}/api/engineers/${id}`, { method: 'DELETE' });
        closeModal('engineer');
        await loadData();
        showToast('Engineer deleted', 'success');
    } catch (err) {
        showToast('Failed to delete engineer', 'error');
    }
}

// ============================================================================
// Utilities
// ============================================================================

function openModal(type) {
    document.getElementById(`modal-${type}`).classList.remove('hidden');
}

function closeModal(type) {
    document.getElementById(`modal-${type}`).classList.add('hidden');
}

function populateOwnerDropdowns() {
    const selects = [document.getElementById('project-owner')];
    selects.forEach(select => {
        if (select) {
            select.innerHTML = '<option value="">-- Select Owner --</option>' + engineers.map(e => `<option value="${e.id}">${e.name}</option>`).join('');
        }
    });
}

function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 3000);
}

// ============================================================================
// Jira Integration
// ============================================================================

async function checkJiraConfig() {
    try {
        const response = await fetch(`${API}/api/jira/config`);
        const config = await response.json();
        
        const banner = document.getElementById('jira-expiry-banner');
        const message = document.getElementById('jira-expiry-message');
        
        if (config.isExpired) {
            banner.className = 'bg-red-600 text-white px-4 py-3 text-center font-medium';
            message.textContent = `⚠️ Jira API key expired on ${config.expiryDate}. Please update your API key.`;
            banner.classList.remove('hidden');
        } else if (config.showWarning) {
            banner.className = 'bg-yellow-500 text-white px-4 py-3 text-center font-medium';
            message.textContent = `⚠️ Jira API key expires in ${config.daysUntilExpiry} days (${config.expiryDate}). Please plan to renew it.`;
            banner.classList.remove('hidden');
        }
    } catch (err) {
        console.error('Failed to check Jira config:', err);
    }
}

async function openJiraModal(issueKey, projectName) {
    const modal = document.getElementById('modal-jira');
    const mainIssue = document.getElementById('jira-main-issue');
    const childrenList = document.getElementById('jira-children-list');
    document.getElementById('jira-project-name').textContent = projectName;
    
    // Show loading state
    mainIssue.innerHTML = '<div class="flex items-center justify-center py-4"><div class="spinner"></div><span class="ml-3 text-gray-600">Loading Jira data...</span></div>';
    childrenList.innerHTML = '';
    modal.classList.remove('hidden');
    
    try {
        const response = await fetch(`${API}/api/ignition/ops/jira/${issueKey}`);
        
        if (!response.ok) {
            const error = await response.json();
            mainIssue.innerHTML = `<div class="text-center py-4"><p class="text-red-600 font-medium">Failed to load Jira data</p><p class="text-gray-600 text-sm mt-1">${error.error || 'Unknown error'}</p></div>`;
            return;
        }
        
        const data = await response.json();
        const issue = data.issue;
        
        // Render main issue
        mainIssue.innerHTML = `
            <div class="flex items-start justify-between">
                <div>
                    <div class="flex items-center space-x-2 mb-2">
                        <a href="${issue.url}" target="_blank" class="text-lg font-bold text-blue-600 hover:underline">${issue.key}</a>
                        <span class="px-2 py-1 text-xs rounded ${getJiraStatusClass(issue.statusCategory)}">${issue.status}</span>
                    </div>
                    <p class="text-gray-800 font-medium">${issue.summary}</p>
                    <div class="mt-2 text-sm text-gray-600">
                        <span class="mr-4">Type: <span class="font-medium">${issue.issueType}</span></span>
                        ${issue.priority ? `<span class="mr-4">Priority: <span class="font-medium">${issue.priority}</span></span>` : ''}
                        <span>Assignee: <span class="font-medium">${issue.assignee}</span></span>
                    </div>
                </div>
                <a href="${issue.url}" target="_blank" class="flex-shrink-0 px-3 py-2 bg-blue-600 text-white text-sm rounded hover:bg-blue-700">
                    Open in Jira →
                </a>
            </div>
        `;
        
        // Render children
        if (data.children.length === 0) {
            childrenList.innerHTML = '<p class="text-gray-500 text-center py-4">No subtasks or child issues found</p>';
        } else {
            childrenList.innerHTML = data.children.map(child => `
                <a href="${child.url}" target="_blank" class="block p-3 bg-gray-50 rounded-lg border border-gray-200 hover:bg-gray-100 transition-colors">
                    <div class="flex items-center justify-between">
                        <div class="flex items-center space-x-3">
                            <span class="font-mono text-sm text-blue-600">${child.key}</span>
                            <span class="px-2 py-0.5 text-xs rounded ${getJiraStatusClass(child.statusCategory)}">${child.status}</span>
                        </div>
                        <span class="text-xs text-gray-500">${child.issueType}</span>
                    </div>
                    <p class="text-gray-700 text-sm mt-1">${child.summary}</p>
                    <p class="text-xs text-gray-500 mt-1">Assignee: ${child.assignee}</p>
                </a>
            `).join('');
        }
        
    } catch (err) {
        mainIssue.innerHTML = `<div class="text-center py-4"><p class="text-red-600 font-medium">Failed to load Jira data</p><p class="text-gray-600 text-sm mt-1">${err.message}</p></div>`;
        console.error('Jira fetch error:', err);
    }
}

function getJiraStatusClass(statusCategory) {
    const classes = {
        'To Do': 'bg-gray-100 text-gray-700',
        'In Progress': 'bg-blue-100 text-blue-700',
        'Done': 'bg-green-100 text-green-700'
    };
    return classes[statusCategory] || 'bg-gray-100 text-gray-700';
}

// ============================================================================
// Budget Tab
// ============================================================================

let budgetChartInstance = null;
let expenseCategoryChartInstance = null;
let budgetYearFilter = 'all';

function handleBudgetYearFilter(value) {
    budgetYearFilter = value;
    renderBudget();
}

// Budget-specific filter handlers
function handleBudgetLocationFilterChange(value, isChecked) {
    if (isChecked) {
        if (!locationFilters.includes(value)) locationFilters.push(value);
    } else {
        locationFilters = locationFilters.filter(v => v !== value);
    }
    renderBudget();
}

function handleBudgetOwnerFilterChange(value, isChecked) {
    if (isChecked) {
        if (!ownerFilters.includes(value)) ownerFilters.push(value);
    } else {
        ownerFilters = ownerFilters.filter(v => v !== value);
    }
    renderBudget();
}

function handleBudgetPriorityFilterChange(value, isChecked) {
    if (isChecked) {
        if (!priorityFilters.includes(value)) priorityFilters.push(value);
    } else {
        priorityFilters = priorityFilters.filter(v => v !== value);
    }
    renderBudget();
}

function handleBudgetStatusFilterChange(value, isChecked) {
    if (isChecked) {
        if (!statusFilters.includes(value)) statusFilters.push(value);
    } else {
        statusFilters = statusFilters.filter(v => v !== value);
    }
    renderBudget();
}

function clearBudgetFilters() {
    locationFilters = [];
    ownerFilters = [];
    priorityFilters = [];
    statusFilters = [];
    budgetYearFilter = 'all';
    renderBudget();
}

function renderBudget() {
    const container = document.getElementById('content-budget');

    // Filter options
    const uniqueOwners = [...new Set(projects.map(p => p.owner).filter(Boolean))];
    const locations = ['Module Line', 'Pack Line', 'Line Agnostic'];
    const priorities = ['Critical', 'High', 'Medium', 'Low'];
    const statuses = ['On Track', 'At Risk', 'Behind', 'Planned', 'Completed', 'Cancelled'];

    // Get all years from projects (based on start/end dates)
    const allYears = new Set();
    projects.forEach(p => {
        if (p.startDate) allYears.add(parseInt(p.startDate.split('-')[0]));
        if (p.endDate) allYears.add(parseInt(p.endDate.split('-')[0]));
        p.expenses?.forEach(e => {
            if (e.date) allYears.add(parseInt(e.date.split('-')[0]));
        });
    });
    const yearOptions = [...allYears].sort((a, b) => a - b);

    const hasActiveFilters = locationFilters.length > 0 || ownerFilters.length > 0 ||
                             priorityFilters.length > 0 || statusFilters.length > 0 || budgetYearFilter !== 'all';

    // Filter projects based on selected filters (using multi-select arrays)
    const filteredProjects = projects.filter(p => {
        const matchesLocation = locationFilters.length === 0 || locationFilters.includes(p.location);
        const matchesOwner = ownerFilters.length === 0 || ownerFilters.includes(p.owner);
        const matchesPriority = priorityFilters.length === 0 || priorityFilters.includes(p.priority);
        const matchesStatus = statusFilters.length === 0 || statusFilters.includes(p.status);
        const projectStartYear = p.startDate ? parseInt(p.startDate.split('-')[0]) : null;
        const projectEndYear = p.endDate ? parseInt(p.endDate.split('-')[0]) : null;
        const matchesYear = budgetYearFilter === 'all' ||
            (projectStartYear && projectEndYear &&
             parseInt(budgetYearFilter) >= projectStartYear &&
             parseInt(budgetYearFilter) <= projectEndYear);
        return matchesLocation && matchesOwner && matchesPriority && matchesStatus && matchesYear;
    });

    // Get years from filtered projects
    const years = new Set();
    filteredProjects.forEach(p => {
        if (p.startDate) years.add(parseInt(p.startDate.split('-')[0]));
        if (p.endDate) years.add(parseInt(p.endDate.split('-')[0]));
        p.expenses?.forEach(e => {
            if (e.date) years.add(parseInt(e.date.split('-')[0]));
        });
    });
    const sortedYears = budgetYearFilter !== 'all' ? [parseInt(budgetYearFilter)] : [...years].sort((a, b) => a - b);

    // Calculate totals from filtered projects
    const totalBudget = filteredProjects.reduce((sum, p) => sum + (p.budget || 0), 0);
    const totalSpent = filteredProjects.reduce((sum, p) => sum + (p.spent || 0), 0);
    const totalRemaining = totalBudget - totalSpent;

    // Calculate by year - projects contribute to years they span
    const yearlyData = {};
    sortedYears.forEach(year => {
        yearlyData[year] = { budget: 0, spent: 0, expenses: [] };
    });

    filteredProjects.forEach(p => {
        const startYear = p.startDate ? parseInt(p.startDate.split('-')[0]) : null;
        const endYear = p.endDate ? parseInt(p.endDate.split('-')[0]) : null;

        // Use yearly budget allocations if available, otherwise distribute evenly
        if (p.yearlyBudgets && p.yearlyBudgets.length > 0) {
            // Use explicit yearly budget allocations
            p.yearlyBudgets.forEach(yb => {
                if (yearlyData[yb.year]) {
                    yearlyData[yb.year].budget += yb.amount || 0;
                }
            });
        } else if (startYear && endYear && p.budget) {
            // Fall back to even distribution if no yearly budgets defined
            const yearsSpanned = endYear - startYear + 1;
            const budgetPerYear = p.budget / yearsSpanned;
            for (let y = startYear; y <= endYear; y++) {
                if (yearlyData[y]) {
                    yearlyData[y].budget += budgetPerYear;
                }
            }
        } else if (startYear && p.budget) {
            if (yearlyData[startYear]) {
                yearlyData[startYear].budget += p.budget;
            }
        }

        // Expenses go to their actual year
        p.expenses?.forEach(e => {
            if (e.date) {
                const expYear = parseInt(e.date.split('-')[0]);
                if (yearlyData[expYear]) {
                    yearlyData[expYear].spent += e.amount || 0;
                    yearlyData[expYear].expenses.push({
                        ...e,
                        projectName: p.name
                    });
                }
            }
        });
    });

    // Calculate expense categories from filtered projects
    const categoryTotals = {};
    filteredProjects.forEach(p => {
        p.expenses?.forEach(e => {
            const cat = e.category || 'Other';
            categoryTotals[cat] = (categoryTotals[cat] || 0) + (e.amount || 0);
        });
    });

    container.innerHTML = `
        <div class="flex justify-between items-center mb-4">
            <h2 class="text-2xl font-bold text-gray-800">Budget Summary</h2>
        </div>

        <!-- Filters -->
        <div class="bg-white rounded-lg shadow-md p-4 mb-4">
            <div class="flex items-center space-x-4 mb-4">
                <svg class="w-5 h-5 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z"></path></svg>
                <span class="font-medium text-gray-700">Filters:</span>
                ${hasActiveFilters ? '<button onclick="clearBudgetFilters()" class="text-sm text-blue-600 hover:text-blue-700">Clear Filters</button>' : ''}
                <span class="text-sm text-gray-600">Showing ${filteredProjects.length} of ${projects.length} projects</span>
            </div>
            <div class="grid grid-cols-5 gap-4">
                <div>
                    <label class="block text-sm font-medium text-gray-700 mb-1">Year</label>
                    <select class="w-full px-3 py-2 border border-gray-300 rounded-lg" onchange="handleBudgetYearFilter(this.value)">
                        <option value="all" ${budgetYearFilter === 'all' ? 'selected' : ''}>All Years</option>
                        ${yearOptions.map(y => '<option value="' + y + '" ' + (budgetYearFilter === String(y) ? 'selected' : '') + '>' + y + '</option>').join('')}
                    </select>
                </div>
                <div>
                    <label class="block text-sm font-medium text-gray-700 mb-1">Location</label>
                    ${createMultiSelectFilter('budget-location', 'All Locations', locations, locationFilters, 'handleBudgetLocationFilterChange')}
                </div>
                <div>
                    <label class="block text-sm font-medium text-gray-700 mb-1">Owner</label>
                    ${createMultiSelectFilter('budget-owner', 'All Owners', uniqueOwners, ownerFilters, 'handleBudgetOwnerFilterChange')}
                </div>
                <div>
                    <label class="block text-sm font-medium text-gray-700 mb-1">Priority</label>
                    ${createMultiSelectFilter('budget-priority', 'All Priorities', priorities, priorityFilters, 'handleBudgetPriorityFilterChange')}
                </div>
                <div>
                    <label class="block text-sm font-medium text-gray-700 mb-1">Status</label>
                    ${createMultiSelectFilter('budget-status', 'All Statuses', statuses, statusFilters, 'handleBudgetStatusFilterChange')}
                </div>
            </div>
        </div>

        <!-- Summary Cards -->
        <div class="grid grid-cols-4 gap-4 mb-6">
            <div class="bg-white rounded-lg shadow-md p-4">
                <div class="flex items-center justify-between">
                    <p class="text-sm text-gray-600">Total Budget</p>
                    <svg class="w-8 h-8 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path>
                    </svg>
                </div>
                <p class="text-3xl font-bold text-gray-800 mt-2">$${totalBudget.toLocaleString()}</p>
            </div>
            <div class="bg-white rounded-lg shadow-md p-4">
                <div class="flex items-center justify-between">
                    <p class="text-sm text-gray-600">Total Spent</p>
                    <svg class="w-8 h-8 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z"></path>
                    </svg>
                </div>
                <p class="text-3xl font-bold text-gray-800 mt-2">$${totalSpent.toLocaleString()}</p>
            </div>
            <div class="bg-white rounded-lg shadow-md p-4">
                <div class="flex items-center justify-between">
                    <p class="text-sm text-gray-600">Remaining</p>
                    <svg class="w-8 h-8 ${totalRemaining >= 0 ? 'text-green-600' : 'text-red-600'}" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"></path>
                    </svg>
                </div>
                <p class="text-3xl font-bold ${totalRemaining >= 0 ? 'text-green-600' : 'text-red-600'} mt-2">$${totalRemaining.toLocaleString()}</p>
            </div>
            <div class="bg-white rounded-lg shadow-md p-4">
                <div class="flex items-center justify-between">
                    <p class="text-sm text-gray-600">Budget Utilization</p>
                    <svg class="w-8 h-8 text-purple-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"></path>
                    </svg>
                </div>
                <p class="text-3xl font-bold text-gray-800 mt-2">${totalBudget > 0 ? Math.round((totalSpent / totalBudget) * 100) : 0}%</p>
            </div>
        </div>

        <!-- Charts Row -->
        <div class="grid grid-cols-2 gap-4 mb-6">
            <!-- Budget vs Spent by Year Chart -->
            <div class="bg-white rounded-lg shadow-md p-4">
                <h3 class="text-lg font-semibold text-gray-800 mb-4">Budget vs Spent by Year</h3>
                <div class="chart-container"><canvas id="budget-year-chart"></canvas></div>
            </div>

            <!-- Expenses by Category Chart -->
            <div class="bg-white rounded-lg shadow-md p-4">
                <h3 class="text-lg font-semibold text-gray-800 mb-4">Expenses by Category</h3>
                <div class="chart-container"><canvas id="expense-category-chart"></canvas></div>
            </div>
        </div>

        <!-- Yearly Breakdown Table -->
        <div class="bg-white rounded-lg shadow-md p-4 mb-6">
            <h3 class="text-lg font-semibold text-gray-800 mb-4">Yearly Breakdown</h3>
            <div class="overflow-x-auto">
                <table class="min-w-full text-sm">
                    <thead>
                        <tr class="border-b border-gray-300 bg-gray-50">
                            <th class="p-3 text-left font-semibold text-gray-700">Year</th>
                            <th class="p-3 text-right font-semibold text-gray-700">Budget</th>
                            <th class="p-3 text-right font-semibold text-gray-700">Spent</th>
                            <th class="p-3 text-right font-semibold text-gray-700">Remaining</th>
                            <th class="p-3 text-right font-semibold text-gray-700">Utilization</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${sortedYears.map(year => {
                            const data = yearlyData[year];
                            const remaining = data.budget - data.spent;
                            const utilization = data.budget > 0 ? Math.round((data.spent / data.budget) * 100) : 0;
                            const utilizationColor = utilization > 100 ? 'text-red-600' : utilization > 80 ? 'text-yellow-600' : 'text-green-600';
                            return `
                                <tr class="border-b border-gray-200 hover:bg-gray-50">
                                    <td class="p-3 font-medium text-gray-800">${year}</td>
                                    <td class="p-3 text-right text-gray-700">$${Math.round(data.budget).toLocaleString()}</td>
                                    <td class="p-3 text-right text-gray-700">$${Math.round(data.spent).toLocaleString()}</td>
                                    <td class="p-3 text-right ${remaining >= 0 ? 'text-green-600' : 'text-red-600'}">$${Math.round(remaining).toLocaleString()}</td>
                                    <td class="p-3 text-right font-semibold ${utilizationColor}">${utilization}%</td>
                                </tr>
                            `;
                        }).join('')}
                        <tr class="border-t-2 border-gray-400 bg-gray-100 font-semibold">
                            <td class="p-3">TOTAL</td>
                            <td class="p-3 text-right">$${Math.round(totalBudget).toLocaleString()}</td>
                            <td class="p-3 text-right">$${Math.round(totalSpent).toLocaleString()}</td>
                            <td class="p-3 text-right ${totalRemaining >= 0 ? 'text-green-600' : 'text-red-600'}">$${Math.round(totalRemaining).toLocaleString()}</td>
                            <td class="p-3 text-right">${totalBudget > 0 ? Math.round((totalSpent / totalBudget) * 100) : 0}%</td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </div>

        <!-- Project Budget Details -->
        <div class="bg-white rounded-lg shadow-md p-4">
            <h3 class="text-lg font-semibold text-gray-800 mb-4">Project Budget Details</h3>
            <div class="overflow-x-auto">
                <table class="min-w-full text-sm">
                    <thead>
                        <tr class="border-b border-gray-300 bg-gray-50">
                            <th class="p-3 text-left font-semibold text-gray-700">Project</th>
                            <th class="p-3 text-left font-semibold text-gray-700">Year</th>
                            <th class="p-3 text-left font-semibold text-gray-700">Status</th>
                            <th class="p-3 text-right font-semibold text-gray-700">Budget</th>
                            <th class="p-3 text-right font-semibold text-gray-700">Spent</th>
                            <th class="p-3 text-right font-semibold text-gray-700">Remaining</th>
                            <th class="p-3 text-right font-semibold text-gray-700">Utilization</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${filteredProjects.filter(p => p.budget > 0).sort((a, b) => b.budget - a.budget).map(p => {
                            const remaining = p.budget - p.spent;
                            const utilization = p.budget > 0 ? Math.round((p.spent / p.budget) * 100) : 0;
                            const utilizationColor = utilization > 100 ? 'text-red-600' : utilization > 80 ? 'text-yellow-600' : 'text-green-600';
                            const statusColors = {
                                'Active': 'bg-green-100 text-green-700',
                                'On Hold': 'bg-yellow-100 text-yellow-700',
                                'Completed': 'bg-blue-100 text-blue-700',
                                'Cancelled': 'bg-red-100 text-red-700',
                                'Planned': 'bg-gray-100 text-gray-700'
                            };
                            const startYear = p.startDate ? p.startDate.split('-')[0] : '';
                            const endYear = p.endDate ? p.endDate.split('-')[0] : '';
                            const yearDisplay = startYear === endYear ? startYear : (startYear && endYear ? startYear + '-' + endYear : startYear || endYear);
                            return `
                                <tr class="border-b border-gray-200 hover:bg-gray-50">
                                    <td class="p-3 font-medium text-gray-800">${p.name}</td>
                                    <td class="p-3 text-gray-700">${yearDisplay}</td>
                                    <td class="p-3"><span class="px-2 py-1 rounded text-xs ${statusColors[p.status] || 'bg-gray-100 text-gray-700'}">${p.status}</span></td>
                                    <td class="p-3 text-right text-gray-700">$${p.budget.toLocaleString()}</td>
                                    <td class="p-3 text-right text-gray-700">$${p.spent.toLocaleString()}</td>
                                    <td class="p-3 text-right ${remaining >= 0 ? 'text-green-600' : 'text-red-600'}">$${remaining.toLocaleString()}</td>
                                    <td class="p-3 text-right font-semibold ${utilizationColor}">${utilization}%</td>
                                </tr>
                            `;
                        }).join('')}
                    </tbody>
                </table>
            </div>
        </div>
    `;

    // Render Budget vs Spent chart
    renderBudgetYearChart(sortedYears, yearlyData);

    // Render Category chart
    renderExpenseCategoryChart(categoryTotals);
}

function renderBudgetYearChart(years, yearlyData) {
    const ctx = document.getElementById('budget-year-chart');
    if (!ctx) return;

    if (budgetChartInstance) {
        budgetChartInstance.destroy();
    }

    budgetChartInstance = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: years,
            datasets: [
                {
                    label: 'Budget',
                    data: years.map(y => Math.round(yearlyData[y].budget)),
                    backgroundColor: '#3b82f6',
                    borderRadius: 4
                },
                {
                    label: 'Spent',
                    data: years.map(y => Math.round(yearlyData[y].spent)),
                    backgroundColor: '#ef4444',
                    borderRadius: 4
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                y: {
                    beginAtZero: true,
                    ticks: {
                        callback: value => '$' + value.toLocaleString()
                    }
                }
            },
            plugins: {
                legend: { display: true, position: 'top' },
                tooltip: {
                    callbacks: {
                        label: context => context.dataset.label + ': $' + context.raw.toLocaleString()
                    }
                }
            }
        }
    });
}

function renderExpenseCategoryChart(categoryTotals) {
    const ctx = document.getElementById('expense-category-chart');
    if (!ctx) return;

    if (expenseCategoryChartInstance) {
        expenseCategoryChartInstance.destroy();
    }

    const categories = Object.keys(categoryTotals);
    const values = Object.values(categoryTotals);
    const colors = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#06b6d4', '#f97316'];

    expenseCategoryChartInstance = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: categories,
            datasets: [{
                data: values,
                backgroundColor: colors.slice(0, categories.length),
                borderWidth: 2,
                borderColor: '#fff'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: true, position: 'right' },
                tooltip: {
                    callbacks: {
                        label: context => context.label + ': $' + context.raw.toLocaleString()
                    }
                }
            }
        }
    });
}

// ============================================================================
// Authentication & User Menu
// ============================================================================

async function checkAuthStatus() {
    try {
        const response = await fetch(`${API}/api/auth/status`);
        const auth = await response.json();
        
        // Update global auth state
        authState = {
            authenticated: auth.authenticated,
            username: auth.username,
            isAdmin: auth.isAdmin,
            engineerId: auth.engineerId,
            engineerName: auth.engineerName
        };
        
        const statusEl = document.getElementById('user-menu-status');
        const itemsEl = document.getElementById('user-menu-items');
        
        if (auth.authenticated) {
            statusEl.innerHTML = `
                <p class="text-sm font-medium text-gray-800">${auth.username}</p>
                <p class="text-xs text-gray-500">${auth.isAdmin ? 'Administrator' : 'Engineer'}</p>
            `;
            
            let menuHtml = '';
            if (auth.isAdmin) {
                menuHtml += '<a href="/admin" class="block px-4 py-2 text-sm text-gray-700 hover:bg-gray-100">Admin Panel</a>';
            }
            menuHtml += '<a href="/logout" class="block px-4 py-2 text-sm text-red-600 hover:bg-gray-100">Logout</a>';
            itemsEl.innerHTML = menuHtml;
        } else {
            statusEl.innerHTML = '<p class="text-sm text-gray-500">Not logged in</p>';
            itemsEl.innerHTML = '<a href="/login" class="block px-4 py-2 text-sm text-gray-700 hover:bg-gray-100">Login</a>';
        }
    } catch (err) {
        console.error('Failed to check auth status:', err);
    }
}

function toggleUserMenu() {
    const menu = document.getElementById('user-menu');
    menu.classList.toggle('hidden');
}


// ============================================================================
// Permission Helpers
// ============================================================================

function canEditProject(project) {
    if (!authState.authenticated) return false;
    if (authState.isAdmin) return true;
    if (!authState.engineerId) return false;
    // Owner can edit
    if (project.ownerId === authState.engineerId) return true;
    // Engineers assigned to any milestone can edit
    const milestones = project.milestones || [];
    for (const m of milestones) {
        const assignments = m.assignments || [];
        if (assignments.some(a => a.engineerId === authState.engineerId)) {
            return true;
        }
    }
    return false;
}

function canCreateProject() {
    return authState.authenticated && (authState.isAdmin || authState.engineerId);
}

function canEditPlantIssue(issue) {
    if (!authState.authenticated) return false;
    if (authState.isAdmin) return true;
    return issue.createdBy === authState.username;
}

// Show permission error toast
function showPermissionError(message) {
    showToast(message || 'You do not have permission to perform this action', 'error');
}

// Handle API response errors with permission-aware messages
async function handleApiError(response) {
    if (response.status === 401) {
        showToast('Please log in to make changes', 'error');
        return true;
    }
    if (response.status === 403) {
        const data = await response.json().catch(() => ({}));
        showPermissionError(data.error);
        return true;
    }
    return false;
}


// ============================================================================
// Maintenance Message Polling
// ============================================================================

async function checkMaintenanceMessage() {
    try {
        const response = await fetch(`${API}/api/maintenance`);
        const msg = await response.json();
        
        const banner = document.getElementById('maintenance-banner');
        const text = document.getElementById('maintenance-message-text');
        
        if (msg && msg.active) {
            text.textContent = msg.message;
            banner.classList.remove('hidden');
        } else {
            banner.classList.add('hidden');
        }
    } catch (err) {
        // Silently fail - maintenance check is non-critical
    }
}

// ============================================================================
// Plant Issues Tab
// ============================================================================

function renderIssues() {
    const container = document.getElementById('content-issues');
    const locations = ['Module Line', 'Pack Line', 'Line Agnostic'];
    const severities = ['Critical', 'High', 'Medium', 'Low'];
    const statuses = ['Open', 'In Progress', 'Resolved', 'Closed'];
    const categories = ['Equipment', 'Quality', 'Process', 'Safety', 'Other'];
    const hasActiveFilters = issueStatusFilters.length > 0 || issueSeverityFilters.length > 0 ||
                            issueLocationFilters.length > 0 || issueCategoryFilters.length > 0;
    const filtered = getFilteredIssues();

    // Summary counts
    const openCount = plantIssues.filter(i => i.status === 'Open').length;
    const inProgressCount = plantIssues.filter(i => i.status === 'In Progress').length;
    const criticalCount = plantIssues.filter(i => i.severity === 'Critical' && !['Closed', 'Resolved'].includes(i.status)).length;

    container.innerHTML = `
        <div class="flex justify-between items-center mb-4">
            <h2 class="text-2xl font-bold text-gray-800">Plant Issues</h2>
            ${authState.authenticated ? `<button onclick="openIssueModal()" class="flex items-center space-x-2 px-4 py-2 bg-orange-600 text-white rounded-lg hover:bg-orange-700">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4"></path></svg>
                <span>Report Issue</span>
            </button>` : ''}
        </div>

        <!-- Summary Cards -->
        <div class="grid grid-cols-4 gap-4 mb-4">
            <div class="bg-white rounded-lg shadow-md p-4">
                <p class="text-sm text-gray-600">Open Issues</p>
                <p class="text-3xl font-bold text-yellow-600">${openCount}</p>
            </div>
            <div class="bg-white rounded-lg shadow-md p-4">
                <p class="text-sm text-gray-600">In Progress</p>
                <p class="text-3xl font-bold text-blue-600">${inProgressCount}</p>
            </div>
            <div class="bg-white rounded-lg shadow-md p-4">
                <p class="text-sm text-gray-600">Critical Active</p>
                <p class="text-3xl font-bold text-red-600">${criticalCount}</p>
            </div>
            <div class="bg-white rounded-lg shadow-md p-4">
                <p class="text-sm text-gray-600">Total Issues</p>
                <p class="text-3xl font-bold text-gray-800">${plantIssues.length}</p>
            </div>
        </div>

        <!-- Filters -->
        <div class="bg-white rounded-lg shadow-md p-4 mb-4">
            <div class="flex items-center space-x-4 mb-4">
                <svg class="w-5 h-5 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z"></path></svg>
                <span class="font-medium text-gray-700">Filters:</span>
                ${hasActiveFilters ? `<button onclick="clearIssueFilters()" class="text-sm text-orange-600 hover:text-orange-700">Clear Filters</button>` : ''}
                <span class="text-sm text-gray-600" id="issues-filter-count">Showing ${filtered.length} of ${plantIssues.length} issues</span>
            </div>
            <div class="grid grid-cols-5 gap-4">
                <div class="flex-1 relative">
                    <input type="text" id="issue-search" placeholder="Search issues..."
                        class="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg"
                        value="${issueSearchQuery}" oninput="handleIssueSearch(this.value)">
                    <svg class="w-5 h-5 absolute left-3 top-2.5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path>
                    </svg>
                </div>
                ${createMultiSelectFilter('issue-location', 'All Locations', locations, issueLocationFilters, 'handleIssueLocationFilterChange')}
                ${createMultiSelectFilter('issue-severity', 'All Severities', severities, issueSeverityFilters, 'handleIssueSeverityFilterChange')}
                ${createMultiSelectFilter('issue-status', 'All Statuses', statuses, issueStatusFilters, 'handleIssueStatusFilterChange')}
                ${createMultiSelectFilter('issue-category', 'All Categories', categories, issueCategoryFilters, 'handleIssueCategoryFilterChange')}
            </div>
        </div>

        <div class="space-y-4" id="issues-list"></div>
    `;

    updateIssueList();
}

function updateIssueList() {
    const list = document.getElementById('issues-list');
    if (!list) return;
    const filtered = getFilteredIssues();
    if (filtered.length === 0) {
        list.innerHTML = '<p class="text-gray-500 text-center py-8">No issues match your filters</p>';
    } else {
        list.innerHTML = filtered.map(issue => createIssueCard(issue)).join('');
    }
}

function getFilteredIssues() {
    return plantIssues.filter(i => {
        const matchesSearch = issueSearchQuery === '' ||
            i.title.toLowerCase().includes(issueSearchQuery.toLowerCase()) ||
            (i.description && i.description.toLowerCase().includes(issueSearchQuery.toLowerCase()));

        // Handle multi-select filters (empty array = show all, OR logic within filter)
        const matchesStatus = issueStatusFilters.length === 0 || issueStatusFilters.includes(i.status);
        const matchesSeverity = issueSeverityFilters.length === 0 || issueSeverityFilters.includes(i.severity);
        const matchesLocation = issueLocationFilters.length === 0 || issueLocationFilters.includes(i.location);
        const matchesCategory = issueCategoryFilters.length === 0 || issueCategoryFilters.includes(i.category);

        return matchesSearch && matchesStatus && matchesSeverity && matchesLocation && matchesCategory;
    });
}

function handleIssueSearch(value) {
    issueSearchQuery = value;
    updateIssueList();
}

function handleIssueStatusFilterChange(value, isChecked) {
    if (isChecked) {
        if (!issueStatusFilters.includes(value)) {
            issueStatusFilters.push(value);
        }
    } else {
        issueStatusFilters = issueStatusFilters.filter(v => v !== value);
    }
    renderIssues();
}

function handleIssueSeverityFilterChange(value, isChecked) {
    if (isChecked) {
        if (!issueSeverityFilters.includes(value)) {
            issueSeverityFilters.push(value);
        }
    } else {
        issueSeverityFilters = issueSeverityFilters.filter(v => v !== value);
    }
    renderIssues();
}

function handleIssueLocationFilterChange(value, isChecked) {
    if (isChecked) {
        if (!issueLocationFilters.includes(value)) {
            issueLocationFilters.push(value);
        }
    } else {
        issueLocationFilters = issueLocationFilters.filter(v => v !== value);
    }
    renderIssues();
}

function handleIssueCategoryFilterChange(value, isChecked) {
    if (isChecked) {
        if (!issueCategoryFilters.includes(value)) {
            issueCategoryFilters.push(value);
        }
    } else {
        issueCategoryFilters = issueCategoryFilters.filter(v => v !== value);
    }
    renderIssues();
}

function clearIssueFilters() {
    issueSearchQuery = '';
    issueStatusFilters = [];
    issueSeverityFilters = [];
    issueLocationFilters = [];
    issueCategoryFilters = [];
    renderIssues();
}

function getIssueSeverityClass(severity) {
    switch(severity) {
        case 'Critical': return 'bg-red-100 text-red-800';
        case 'High': return 'bg-orange-100 text-orange-800';
        case 'Medium': return 'bg-yellow-100 text-yellow-800';
        case 'Low': return 'bg-green-100 text-green-800';
        default: return 'bg-gray-100 text-gray-800';
    }
}

function getIssueStatusClass(status) {
    switch(status) {
        case 'Open': return 'bg-yellow-100 text-yellow-800';
        case 'In Progress': return 'bg-blue-100 text-blue-800';
        case 'Resolved': return 'bg-green-100 text-green-800';
        case 'Closed': return 'bg-gray-100 text-gray-800';
        default: return 'bg-gray-100 text-gray-800';
    }
}

function isIssueOverdue(issue) {
    if (!issue.targetEndDate || ['Closed', 'Resolved'].includes(issue.status)) return false;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const target = new Date(issue.targetEndDate);
    return target < today;
}

function createIssueCard(issue) {
    const isExpanded = expandedIssues.has(issue.id);
    const overdue = isIssueOverdue(issue);
    const totalHours = (issue.assignments || []).reduce((sum, a) => sum + a.hoursPerWeek, 0);
    const assignedNames = (issue.assignments || []).map(a => a.engineer).join(', ') || 'Unassigned';
    const dueDate = issue.targetEndDate ? new Date(issue.targetEndDate).toLocaleDateString() : 'No due date';

    return `
        <div class="bg-white rounded-lg shadow-md overflow-hidden ${overdue ? 'border-l-4 border-red-500' : ''}">
            <div class="p-4 cursor-pointer hover:bg-gray-50" onclick="toggleIssue(${issue.id})">
                <div class="flex items-center justify-between">
                    <div class="flex items-center space-x-3">
                        <svg class="w-5 h-5 text-gray-400 transform transition-transform ${isExpanded ? 'rotate-90' : ''}" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"></path>
                        </svg>
                        <div>
                            <h3 class="font-semibold text-gray-800">${issue.title}</h3>
                            <p class="text-sm text-gray-600">${issue.location || 'No Location'} ${issue.category ? '| ' + issue.category : ''}</p>
                        </div>
                    </div>
                    <div class="flex items-center space-x-3">
                        ${overdue ? '<span class="px-2 py-1 rounded-full text-xs font-medium bg-red-600 text-white">OVERDUE</span>' : ''}
                        <span class="px-2 py-1 rounded-full text-xs font-medium ${getIssueSeverityClass(issue.severity)}">${issue.severity}</span>
                        <span class="px-2 py-1 rounded-full text-xs font-medium ${getIssueStatusClass(issue.status)}">${issue.status}</span>
                        <span class="text-sm text-gray-600">${totalHours}h/wk</span>
                    </div>
                </div>

                <!-- Owner and Due Date row -->
                <div class="mt-2 flex items-center space-x-4 text-sm text-gray-600">
                    <span><strong>Owner:</strong> ${assignedNames}</span>
                    <span><strong>Due:</strong> ${dueDate}</span>
                </div>

                <!-- Progress bar -->
                <div class="mt-3">
                    <div class="flex justify-between text-sm text-gray-600 mb-1">
                        <span>Progress</span>
                        <span>${issue.progress}%</span>
                    </div>
                    <div class="w-full bg-gray-200 rounded-full h-2">
                        <div class="bg-blue-600 rounded-full h-2" style="width: ${issue.progress}%"></div>
                    </div>
                </div>
            </div>

            ${isExpanded ? `
                <div class="border-t border-gray-200 p-4 bg-gray-50">
                    <div class="grid grid-cols-2 gap-4 mb-4">
                        <div>
                            <p class="text-sm text-gray-600"><strong>Start Date:</strong> ${issue.startDate || 'Not set'}</p>
                            <p class="text-sm text-gray-600"><strong>Target End:</strong> ${issue.targetEndDate || 'Not set'}</p>
                            <p class="text-sm text-gray-600"><strong>Actual End:</strong> ${issue.actualEndDate || 'Not resolved'}</p>
                        </div>
                        <div>
                            <p class="text-sm text-gray-600"><strong>Created:</strong> ${issue.createdAt ? new Date(issue.createdAt).toLocaleDateString() : 'Unknown'}</p>
                            <p class="text-sm text-gray-600"><strong>Created By:</strong> ${issue.createdBy || 'System'}</p>
                        </div>
                    </div>

                    ${issue.description ? `
                        <div class="mb-4">
                            <p class="text-sm font-medium text-gray-700">Description:</p>
                            <p class="text-sm text-gray-600">${issue.description}</p>
                        </div>
                    ` : ''}

                    ${issue.resolutionNotes ? `
                        <div class="mb-4">
                            <p class="text-sm font-medium text-gray-700">Resolution Notes:</p>
                            <p class="text-sm text-gray-600">${issue.resolutionNotes}</p>
                        </div>
                    ` : ''}

                    <!-- Assignments -->
                    <div class="mb-4">
                        <div class="flex justify-between items-center mb-2">
                            <p class="text-sm font-medium text-gray-700">Assigned Engineers (${(issue.assignments || []).length})</p>
                            ${canEditPlantIssue(issue) ? `<button onclick="openIssueAssignmentModal(${issue.id})" class="text-sm text-orange-600 hover:text-orange-700">Manage</button>` : ''}
                        </div>
                        <div class="flex flex-wrap gap-2">
                            ${(issue.assignments || []).length === 0 ? '<span class="text-sm text-gray-500">No engineers assigned</span>' :
                                (issue.assignments || []).map(a => `
                                    <span class="px-2 py-1 bg-orange-100 text-orange-800 rounded text-sm">${a.engineer} (${a.hoursPerWeek}h/wk)</span>
                                `).join('')}
                        </div>
                    </div>

                    <!-- Actions -->
                    <div class="flex space-x-2">
                        ${canEditPlantIssue(issue) ? `
                        <button onclick="openIssueModal(${issue.id})" class="px-3 py-1 bg-orange-600 text-white rounded hover:bg-orange-700 text-sm">Edit Issue</button>
                        <button onclick="openIssueAssignmentModal(${issue.id})" class="px-3 py-1 bg-gray-600 text-white rounded hover:bg-gray-700 text-sm">Manage Team</button>
                        ` : ''}
                    </div>
                </div>
            ` : ''}
        </div>
    `;
}

function toggleIssue(id) {
    if (expandedIssues.has(id)) {
        expandedIssues.delete(id);
    } else {
        expandedIssues.add(id);
    }
    renderIssues();
}

// ============================================================================
// Plant Issue Modal Functions
// ============================================================================

function openIssueModal(id = null) {
    currentIssue = id ? plantIssues.find(i => i.id === id) : null;

    document.getElementById('modal-issue-title').textContent = currentIssue ? 'Edit Issue' : 'Report Issue';
    document.getElementById('issue-id').value = currentIssue?.id || '';
    document.getElementById('issue-title').value = currentIssue?.title || '';
    document.getElementById('issue-description').value = currentIssue?.description || '';
    document.getElementById('issue-location').value = currentIssue?.location || '';
    document.getElementById('issue-category').value = currentIssue?.category || '';
    document.getElementById('issue-severity').value = currentIssue?.severity || 'Medium';
    document.getElementById('issue-status').value = currentIssue?.status || 'Open';
    document.getElementById('issue-start-date').value = currentIssue?.startDate || new Date().toISOString().split('T')[0];
    document.getElementById('issue-target-end-date').value = currentIssue?.targetEndDate || '';
    document.getElementById('issue-actual-end-date').value = currentIssue?.actualEndDate || '';
    document.getElementById('issue-progress').value = currentIssue?.progress || 0;
    document.getElementById('issue-resolution-notes').value = currentIssue?.resolutionNotes || '';

    document.getElementById('btn-delete-issue').classList.toggle('hidden', !currentIssue);

    openModal('issue');
}

async function saveIssue(e) {
    e.preventDefault();

    const id = document.getElementById('issue-id').value;
    const status = document.getElementById('issue-status').value;
    let progress = parseInt(document.getElementById('issue-progress').value) || 0;

    // Automatically set progress to 100% when closing an issue
    if (status === 'Closed') {
        progress = 100;
    }

    const data = {
        title: document.getElementById('issue-title').value,
        description: document.getElementById('issue-description').value,
        location: document.getElementById('issue-location').value || null,
        category: document.getElementById('issue-category').value || null,
        severity: document.getElementById('issue-severity').value,
        status: status,
        startDate: document.getElementById('issue-start-date').value || null,
        targetEndDate: document.getElementById('issue-target-end-date').value || null,
        actualEndDate: document.getElementById('issue-actual-end-date').value || null,
        progress: progress,
        resolutionNotes: document.getElementById('issue-resolution-notes').value
    };

    try {
        const url = id ? `${API}/api/plant-issues/${id}` : `${API}/api/plant-issues`;
        const method = id ? 'PUT' : 'POST';

        const response = await fetch(url, {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data)
        });

        if (await handleApiError(response)) return;
        if (!response.ok) throw new Error('Failed to save issue');

        await loadData();
        closeModal('issue');
        showToast(id ? 'Issue updated' : 'Issue created', 'success');
    } catch (err) {
        showToast('Failed to save issue', 'error');
        console.error(err);
    }
}

async function deleteIssue() {
    if (!currentIssue) return;
    if (!confirm('Are you sure you want to delete this issue?')) return;

    try {
        const response = await fetch(`${API}/api/plant-issues/${currentIssue.id}`, {
            method: 'DELETE'
        });

        if (await handleApiError(response)) return;
        if (!response.ok) throw new Error('Failed to delete issue');

        await loadData();
        closeModal('issue');
        showToast('Issue deleted', 'success');
    } catch (err) {
        showToast('Failed to delete issue', 'error');
        console.error(err);
    }
}

// ============================================================================
// Plant Issue Assignment Modal Functions
// ============================================================================

function openIssueAssignmentModal(issueId) {
    currentIssue = plantIssues.find(i => i.id === issueId);
    if (!currentIssue) return;

    document.getElementById('issue-assignment-id').value = issueId;
    document.getElementById('issue-assignment-title').textContent = currentIssue.title;

    // Populate engineer dropdown
    const select = document.getElementById('new-issue-assignment-engineer');
    const assignedIds = new Set((currentIssue.assignments || []).map(a => a.engineerId));
    select.innerHTML = engineers
        .filter(e => !assignedIds.has(e.id))
        .map(e => `<option value="${e.id}">${e.name}</option>`)
        .join('');

    document.getElementById('new-issue-assignment-hours').value = '';

    updateIssueAssignmentsDisplay();
    openModal('issue-assignment');
}

function updateIssueAssignmentsDisplay() {
    const list = document.getElementById('issue-assignments-list');
    const assignments = currentIssue?.assignments || [];

    if (assignments.length === 0) {
        list.innerHTML = '<p class="text-gray-500 text-sm">No engineers assigned</p>';
        return;
    }

    list.innerHTML = assignments.map(a => `
        <div class="flex items-center justify-between p-2 bg-gray-100 rounded">
            <div>
                <span class="font-medium">${a.engineer}</span>
                <span class="text-gray-600 text-sm ml-2">${a.hoursPerWeek}h/wk</span>
            </div>
            <button onclick="deleteIssueAssignment(${a.id})" class="text-red-600 hover:text-red-700">
                <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path>
                </svg>
            </button>
        </div>
    `).join('');
}

async function addIssueAssignment() {
    const issueId = document.getElementById('issue-assignment-id').value;
    const engineerId = document.getElementById('new-issue-assignment-engineer').value;
    const hours = parseInt(document.getElementById('new-issue-assignment-hours').value) || 0;

    if (!engineerId) {
        showToast('Please select an engineer', 'error');
        return;
    }

    try {
        const response = await fetch(`${API}/api/plant-issues/${issueId}/assignments`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ engineerId: parseInt(engineerId), hoursPerWeek: hours })
        });

        if (await handleApiError(response)) return;
        if (!response.ok) throw new Error('Failed to add assignment');

        await loadData();
        currentIssue = plantIssues.find(i => i.id === parseInt(issueId));

        // Refresh the dropdown
        const select = document.getElementById('new-issue-assignment-engineer');
        const assignedIds = new Set((currentIssue.assignments || []).map(a => a.engineerId));
        select.innerHTML = engineers
            .filter(e => !assignedIds.has(e.id))
            .map(e => `<option value="${e.id}">${e.name}</option>`)
            .join('');

        document.getElementById('new-issue-assignment-hours').value = '';
        updateIssueAssignmentsDisplay();
        showToast('Engineer assigned', 'success');
    } catch (err) {
        showToast('Failed to add assignment', 'error');
        console.error(err);
    }
}

async function deleteIssueAssignment(assignmentId) {
    try {
        const response = await fetch(`${API}/api/plant-issue-assignments/${assignmentId}`, {
            method: 'DELETE'
        });

        if (await handleApiError(response)) return;
        if (!response.ok) throw new Error('Failed to remove assignment');

        const issueId = document.getElementById('issue-assignment-id').value;
        await loadData();
        currentIssue = plantIssues.find(i => i.id === parseInt(issueId));

        // Refresh the dropdown
        const select = document.getElementById('new-issue-assignment-engineer');
        const assignedIds = new Set((currentIssue.assignments || []).map(a => a.engineerId));
        select.innerHTML = engineers
            .filter(e => !assignedIds.has(e.id))
            .map(e => `<option value="${e.id}">${e.name}</option>`)
            .join('');

        updateIssueAssignmentsDisplay();
        showToast('Assignment removed', 'success');
    } catch (err) {
        showToast('Failed to remove assignment', 'error');
        console.error(err);
    }
}

// ============================================================================
// Parking Lot Tab
// ============================================================================

function renderParkingLot() {
    const container = document.getElementById('content-parking-lot');
    if (!Array.isArray(parkingLotItems)) parkingLotItems = [];
    const kpis = ['Safety', 'Quality', 'Delivery', 'Cost', 'People', 'Environment'];
    const locations = ['Module Line', 'Pack Line', 'Line Agnostic'];

    container.innerHTML = `
        <div class="flex justify-between items-center mb-4">
            <h2 class="text-xl font-bold text-gray-800">Parking Lot</h2>
            <button onclick="openParkingLotModal()" class="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 text-sm font-medium">
                + Add Item
            </button>
        </div>

        ${parkingLotItems.length === 0 ? `
            <div class="bg-white rounded-lg shadow-md p-12 text-center text-gray-500">
                <p class="text-lg font-medium">No items in the parking lot</p>
                <p class="text-sm mt-1">Add project ideas to evaluate and prioritize later.</p>
            </div>
        ` : `
        <div class="bg-white rounded-lg shadow-md overflow-hidden">
            <table class="w-full text-sm">
                <thead class="bg-gray-50 border-b border-gray-200">
                    <tr>
                        <th class="text-left px-4 py-3 font-semibold text-gray-700">Project Name</th>
                        <th class="text-left px-4 py-3 font-semibold text-gray-700">Description</th>
                        <th class="text-left px-4 py-3 font-semibold text-gray-700">Location</th>
                        <th class="text-left px-4 py-3 font-semibold text-gray-700">Est. Cost Range</th>
                        <th class="text-left px-4 py-3 font-semibold text-gray-700">Est. Time Range</th>
                        <th class="text-left px-4 py-3 font-semibold text-gray-700">Owner</th>
                        <th class="text-left px-4 py-3 font-semibold text-gray-700">KPI Target</th>
                        <th class="text-left px-4 py-3 font-semibold text-gray-700">Added By</th>
                        <th class="text-right px-4 py-3 font-semibold text-gray-700">Actions</th>
                    </tr>
                </thead>
                <tbody class="divide-y divide-gray-100">
                    ${parkingLotItems.map(item => `
                    <tr class="hover:bg-gray-50">
                        <td class="px-4 py-3 font-medium text-gray-900">${(item.name)}</td>
                        <td class="px-4 py-3 text-gray-600 max-w-xs">
                            <div class="truncate max-w-xs" title="${(item.description || '')}">${(item.description || '—')}</div>
                        </td>
                        <td class="px-4 py-3 text-gray-700">${item.location || '—'}</td>
                        <td class="px-4 py-3 text-gray-700">${
                            item.estimatedCostMin != null || item.estimatedCostMax != null
                                ? [item.estimatedCostMin, item.estimatedCostMax].filter(v => v != null).map(v => '$' + Number(v).toLocaleString()).join(' – ')
                                : '—'
                        }</td>
                        <td class="px-4 py-3 text-gray-700">${
                            item.estimatedTimeMin || item.estimatedTimeMax
                                ? [item.estimatedTimeMin, item.estimatedTimeMax].filter(Boolean).join(' – ')
                                : '—'
                        }</td>
                        <td class="px-4 py-3 text-gray-700">${item.ownerName || '—'}</td>
                        <td class="px-4 py-3">
                            ${item.kpiTarget ? `<span class="px-2 py-1 bg-blue-100 text-blue-800 rounded-full text-xs font-medium">${(item.kpiTarget)}</span>` : '—'}
                        </td>
                        <td class="px-4 py-3 text-gray-500">${(item.createdBy || '')}</td>
                        <td class="px-4 py-3 text-right">
                            <button onclick="promoteParkingLotItem(${item.id}, '${(item.name || '').replace(/'/g, "\\'")}')" class="text-green-600 hover:text-green-800 mr-3 text-xs font-medium">→ Export to Project</button>
                            <button onclick="openParkingLotModal(${item.id})" class="text-blue-600 hover:text-blue-800 mr-3 text-xs font-medium">Edit</button>
                            <button onclick="deleteParkingLotItem(${item.id})" class="text-red-600 hover:text-red-800 text-xs font-medium">Delete</button>
                        </td>
                    </tr>
                    `).join('')}
                </tbody>
            </table>
        </div>
        `}

        <!-- Parking Lot Modal -->
        <div id="modal-parking-lot" class="modal hidden fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
            <div class="bg-white rounded-lg p-6 w-full max-w-lg">
                <div class="flex justify-between items-center mb-4">
                    <h3 class="text-xl font-bold" id="parking-lot-modal-title">Add Parking Lot Item</h3>
                    <button onclick="closeParkingLotModal()" class="text-gray-500 hover:text-gray-700">
                        <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/>
                        </svg>
                    </button>
                </div>
                <div class="space-y-4">
                    <div>
                        <label class="block text-sm font-medium text-gray-700 mb-1">Project Name *</label>
                        <input id="pl-name" type="text" class="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="Enter project name">
                    </div>
                    <div>
                        <label class="block text-sm font-medium text-gray-700 mb-1">Description</label>
                        <textarea id="pl-description" rows="3" class="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="What problem does this solve?"></textarea>
                    </div>
                    <div>
                        <label class="block text-sm font-medium text-gray-700 mb-1">Estimated Cost Range ($)</label>
                        <div class="flex items-center gap-2">
                            <input id="pl-cost-min" type="number" min="0" class="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="Min">
                            <span class="text-gray-400 text-sm">to</span>
                            <input id="pl-cost-max" type="number" min="0" class="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="Max">
                        </div>
                    </div>
                    <div>
                        <label class="block text-sm font-medium text-gray-700 mb-1">Estimated Time Range</label>
                        <div class="flex items-center gap-2">
                            <input id="pl-time-min" type="text" class="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="e.g. 3 months">
                            <span class="text-gray-400 text-sm">to</span>
                            <input id="pl-time-max" type="text" class="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="e.g. 6 months">
                        </div>
                    </div>
                    <div class="grid grid-cols-2 gap-4">
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Location</label>
                            <select id="pl-location" class="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                                <option value="">— Select Location —</option>
                                ${locations.map(l => `<option value="${l}">${l}</option>`).join('')}
                            </select>
                        </div>
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Owner</label>
                            <select id="pl-owner" class="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                                <option value="">— TBD —</option>
                                ${engineers.map(e => `<option value="${e.id}">${e.name}</option>`).join('')}
                            </select>
                        </div>
                    </div>
                    <div>
                        <label class="block text-sm font-medium text-gray-700 mb-1">KPI Target</label>
                        <select id="pl-kpi" class="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                            <option value="">— Select KPI —</option>
                            ${kpis.map(k => `<option value="${k}">${k}</option>`).join('')}
                        </select>
                    </div>
                </div>
                <div class="flex justify-end gap-3 mt-6">
                    <button onclick="closeParkingLotModal()" class="px-4 py-2 text-sm text-gray-600 hover:text-gray-800">Cancel</button>
                    <button onclick="saveParkingLotItem()" class="px-4 py-2 bg-blue-600 text-white text-sm rounded-lg hover:bg-blue-700 font-medium">Save</button>
                </div>
            </div>
        </div>
    `;
}

function openParkingLotModal(id) {
    currentParkingLotItem = id ? parkingLotItems.find(i => i.id === id) : null;
    document.getElementById('parking-lot-modal-title').textContent = currentParkingLotItem ? 'Edit Parking Lot Item' : 'Add Parking Lot Item';
    document.getElementById('pl-name').value = currentParkingLotItem ? currentParkingLotItem.name : '';
    document.getElementById('pl-description').value = currentParkingLotItem ? (currentParkingLotItem.description || '') : '';
    document.getElementById('pl-cost-min').value = currentParkingLotItem && currentParkingLotItem.estimatedCostMin != null ? currentParkingLotItem.estimatedCostMin : '';
    document.getElementById('pl-cost-max').value = currentParkingLotItem && currentParkingLotItem.estimatedCostMax != null ? currentParkingLotItem.estimatedCostMax : '';
    document.getElementById('pl-time-min').value = currentParkingLotItem ? (currentParkingLotItem.estimatedTimeMin || '') : '';
    document.getElementById('pl-time-max').value = currentParkingLotItem ? (currentParkingLotItem.estimatedTimeMax || '') : '';
    document.getElementById('pl-location').value = currentParkingLotItem ? (currentParkingLotItem.location || '') : '';
    document.getElementById('pl-owner').value = currentParkingLotItem && currentParkingLotItem.ownerId ? currentParkingLotItem.ownerId : '';
    document.getElementById('pl-kpi').value = currentParkingLotItem ? (currentParkingLotItem.kpiTarget || '') : '';
    document.getElementById('modal-parking-lot').classList.remove('hidden');
}

function closeParkingLotModal() {
    document.getElementById('modal-parking-lot').classList.add('hidden');
    currentParkingLotItem = null;
}

async function saveParkingLotItem() {
    const name = document.getElementById('pl-name').value.trim();
    if (!name) { showToast('Project name is required', 'error'); return; }

    const payload = {
        name,
        description: document.getElementById('pl-description').value.trim(),
        estimatedCostMin: document.getElementById('pl-cost-min').value !== '' ? parseFloat(document.getElementById('pl-cost-min').value) : null,
        estimatedCostMax: document.getElementById('pl-cost-max').value !== '' ? parseFloat(document.getElementById('pl-cost-max').value) : null,
        estimatedTimeMin: document.getElementById('pl-time-min').value.trim(),
        estimatedTimeMax: document.getElementById('pl-time-max').value.trim(),
        kpiTarget: document.getElementById('pl-kpi').value,
        location: document.getElementById('pl-location').value,
        ownerId: document.getElementById('pl-owner').value ? parseInt(document.getElementById('pl-owner').value) : null
    };

    try {
        const url = currentParkingLotItem ? `${API}/api/parking-lot/${currentParkingLotItem.id}` : `${API}/api/parking-lot`;
        const method = currentParkingLotItem ? 'PUT' : 'POST';
        const response = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
        if (await handleApiError(response)) return;
        if (!response.ok) throw new Error('Failed to save');
        await loadData();
        closeParkingLotModal();
        showToast(currentParkingLotItem ? 'Item updated' : 'Item added', 'success');
    } catch (err) {
        showToast('Failed to save item', 'error');
        console.error(err);
    }
}

async function promoteParkingLotItem(id, name) {
    if (!confirm(`Export "${name}" to the Projects tab?\n\nIt will be removed from the Parking Lot and created as a Planned project. You can fill in the remaining details there.`)) return;
    try {
        const response = await fetch(`${API}/api/parking-lot/${id}/promote`, { method: 'POST' });
        if (await handleApiError(response)) return;
        if (!response.ok) throw new Error('Failed to promote');
        await loadData();
        setTab('projects');
        showToast(`"${name}" added to Projects`, 'success');
    } catch (err) {
        showToast('Failed to export to project', 'error');
        console.error(err);
    }
}

async function deleteParkingLotItem(id) {
    if (!confirm('Delete this parking lot item?')) return;
    try {
        const response = await fetch(`${API}/api/parking-lot/${id}`, { method: 'DELETE' });
        if (await handleApiError(response)) return;
        if (!response.ok) throw new Error('Failed to delete');
        await loadData();
        showToast('Item deleted', 'success');
    } catch (err) {
        showToast('Failed to delete item', 'error');
        console.error(err);
    }
}

// ============================================================================
// KPI Scorecard Tab
// ============================================================================

// KPI State
let kpiMetrics = [];
let kpiView = 'table'; // 'table' or 'chart'
let kpiChartInstance = null;
let kpiCollapsed = {};
const KPI_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const KPI_CUR_Y = new Date().getFullYear();
const KPI_CUR_M = new Date().getMonth();

// KPI Date range
let kpiRange = { y1: KPI_CUR_Y, m1: 0, y2: KPI_CUR_Y, m2: 11 };
let kpiPreset = 'year';
let kpiSel = { metricId: null, key: null }; // Selected cell

// KPI Units of Measure
const KPI_UOM = {
    pct: { label: 'Percent (%)', suf: '%' },
    dec: { label: 'Decimal (0-1)', suf: '' },
    count: { label: 'Count', suf: '' },
    hc: { label: 'Headcount', suf: '' },
    min: { label: 'Minutes', suf: ' min' },
    sec: { label: 'Seconds', suf: ' s' },
    hr: { label: 'Hours', suf: ' h' },
    usd: { label: 'Dollars ($)', pre: '$', suf: '' },
    none: { label: 'Other / none', suf: '' }
};

// KPI Calculation methods
const KPI_CALC = {
    pct: { label: 'Rolled yield (multiply yields)', sym: '×' },
    product: { label: 'Multiply', sym: '×' },
    sum: { label: 'Add', sym: '+' },
    avg: { label: 'Average', sym: ',' }
};

// Helper: escape text for safe insertion into HTML (text content and quoted attributes)
function escapeHtml(value) {
    if (value === null || value === undefined) return '';
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// Helper: month key (e.g., "2026-09")
function kpiMkey(y, m) {
    return `${y}-${String(m + 1).padStart(2, '0')}`;
}

// Helper: parse key to {y, m}
function kpiParseKey(k) {
    const [y, m] = k.split('-').map(Number);
    return { y, m: m - 1 };
}

// Helper: key label (e.g., "Sep 2026")
function kpiKeyLabel(k, short) {
    const { y, m } = kpiParseKey(k);
    return short ? `${KPI_MONTHS[m]} '${String(y).slice(2)}` : `${KPI_MONTHS[m]} ${y}`;
}

// Helper: get keys between two dates
function kpiKeysBetween(y1, m1, y2, m2) {
    const keys = [];
    let y = y1, m = m1;
    while (y < y2 || (y === y2 && m <= m2)) {
        keys.push(kpiMkey(y, m));
        m++;
        if (m > 11) { m = 0; y++; }
    }
    return keys;
}

// Helper: get keys for current range
function kpiRangeKeys() {
    return kpiKeysBetween(kpiRange.y1, kpiRange.m1, kpiRange.y2, kpiRange.m2);
}

// Helper: format number
function kpiFmt(v) {
    return v == null || v === '' ? '–' : (Math.round(v * 100) / 100).toLocaleString('en-US');
}

// Helper: format with unit
function kpiFmtU(met, v) {
    if (v == null || v === '') return '–';
    const uom = KPI_UOM[met.uom] || KPI_UOM.none;
    return (uom.pre || '') + kpiFmt(v) + (uom.suf || '');
}

// Helper: get metric by id
function kpiGetMetric(id) {
    return kpiMetrics.find(m => m.id === id);
}

// Helper: get feeders of a metric
function kpiFeedersOf(id) {
    return kpiMetrics.filter(m => m.parentId === id);
}

// Helper: get value for metric and month
function kpiGetValue(met, k) {
    const v = met.values?.[k] || { target: null, actual: null };
    // Check if this is calculated from feeders
    const ci = kpiCalcInfo(met, k);
    if (ci && ci.ready) {
        return { target: v.target, actual: ci.value, calc: true, manual: v.actual };
    }
    return { target: v.target, actual: v.actual, calc: false };
}

// Helper: get status (hit/miss/empty)
function kpiStatus(met, k) {
    const v = kpiGetValue(met, k);
    if (v.actual == null || v.target == null) return 'empty';
    return met.direction === 'up' ? (v.actual >= v.target ? 'hit' : 'miss') : (v.actual <= v.target ? 'hit' : 'miss');
}

// Helper: calculate rolled up value from feeders
function kpiCalcInfo(met, k) {
    const fs = kpiFeedersOf(met.id);
    if (!fs.length) return null;

    const method = met.calcMethod || 'pct';
    const parts = fs.map(f => {
        const raw = f.values?.[k]?.actual;
        return { met: f, raw, a: raw };
    });

    const ready = parts.every(p => p.a != null);
    if (!ready) return { method, parts, ready: false, value: null };

    let value;
    const vals = parts.map(p => p.a);
    switch (method) {
        case 'pct':
            value = vals.reduce((p, v) => p * (v / 100), 1) * 100;
            break;
        case 'product':
            value = vals.reduce((p, v) => p * v, 1);
            break;
        case 'sum':
            value = vals.reduce((p, v) => p + v, 0);
            break;
        case 'avg':
            value = vals.reduce((p, v) => p + v, 0) / vals.length;
            break;
        default:
            value = null;
    }

    return { method, parts, ready: true, value };
}

// Helper: get comments for metric and month
function kpiGetComments(met, k) {
    return met.comments?.[k] || [];
}

// Load KPI data from API
async function loadKPIs() {
    try {
        const response = await fetch(`${API}/api/kpis`);
        if (!response.ok) throw new Error('Failed to load KPIs');
        kpiMetrics = await response.json();

        // Set initial selection if none
        if (!kpiSel.metricId && kpiMetrics.length > 0) {
            kpiSel.metricId = kpiMetrics[0].id;
            kpiSel.key = kpiMkey(KPI_CUR_Y, KPI_CUR_M);
        }
    } catch (err) {
        console.error('Failed to load KPIs:', err);
        kpiMetrics = [];
    }
}

// Render KPIs tab
async function renderKPIs() {
    const container = document.getElementById('content-kpis');

    // Load data if not loaded
    if (kpiMetrics.length === 0) {
        container.innerHTML = '<div class="text-center py-8 text-gray-500">Loading KPIs...</div>';
        await loadKPIs();
    }

    const keys = kpiRangeKeys();

    // Ensure selection is in range
    if (!keys.includes(kpiSel.key)) {
        const today = kpiMkey(KPI_CUR_Y, KPI_CUR_M);
        kpiSel.key = keys.includes(today) ? today : keys[keys.length - 1];
    }

    container.innerHTML = `
        <div class="mb-4 flex flex-wrap items-center justify-between gap-4">
            <h2 class="text-xl font-bold">KPI Scorecard</h2>
            <div class="flex items-center gap-3">
                <div class="kpi-view-toggle">
                    <button onclick="setKPIView('table')" class="${kpiView === 'table' ? 'active' : ''}">Table</button>
                    <button onclick="setKPIView('chart')" class="${kpiView === 'chart' ? 'active' : ''}">Graph</button>
                </div>
                ${authState.authenticated ? `
                <button onclick="openKPIDialog()" class="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700">
                    Add KPI
                </button>
                ` : ''}
                <button onclick="exportKPIsCSV()" class="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50">
                    Export CSV
                </button>
            </div>
        </div>

        <!-- Filter Bar -->
        <div class="kpi-filterbar">
            <div class="kpi-filter-group">
                <div>
                    <label class="block text-sm font-medium text-gray-700 mb-1">From</label>
                    <select id="kpi-m1" onchange="onKPIRangeChange()" class="w-full px-3 py-2 border border-gray-300 rounded-lg">
                        ${KPI_MONTHS.map((n, i) => `<option value="${i}" ${i === kpiRange.m1 ? 'selected' : ''}>${n}</option>`).join('')}
                    </select>
                </div>
                <div>
                    <select id="kpi-y1" onchange="onKPIRangeChange()" class="w-full px-3 py-2 border border-gray-300 rounded-lg">
                        ${kpiYearList().map(y => `<option value="${y}" ${y === kpiRange.y1 ? 'selected' : ''}>${y}</option>`).join('')}
                    </select>
                </div>
            </div>
            <span class="kpi-to">to</span>
            <div class="kpi-filter-group">
                <div>
                    <label class="block text-sm font-medium text-gray-700 mb-1">To</label>
                    <select id="kpi-m2" onchange="onKPIRangeChange()" class="w-full px-3 py-2 border border-gray-300 rounded-lg">
                        ${KPI_MONTHS.map((n, i) => `<option value="${i}" ${i === kpiRange.m2 ? 'selected' : ''}>${n}</option>`).join('')}
                    </select>
                </div>
                <div>
                    <select id="kpi-y2" onchange="onKPIRangeChange()" class="w-full px-3 py-2 border border-gray-300 rounded-lg">
                        ${kpiYearList().map(y => `<option value="${y}" ${y === kpiRange.y2 ? 'selected' : ''}>${y}</option>`).join('')}
                    </select>
                </div>
            </div>
            <div class="kpi-presets">
                <button onclick="applyKPIPreset('year')" class="px-3 py-2 border border-gray-300 rounded-lg ${kpiPreset === 'year' ? 'active' : ''}">This Year</button>
                <button onclick="applyKPIPreset('ytd')" class="px-3 py-2 border border-gray-300 rounded-lg ${kpiPreset === 'ytd' ? 'active' : ''}">YTD</button>
                <button onclick="applyKPIPreset('l12')" class="px-3 py-2 border border-gray-300 rounded-lg ${kpiPreset === 'l12' ? 'active' : ''}">Last 12 Mo</button>
            </div>
            <span class="kpi-count">${keys.length} month${keys.length === 1 ? '' : 's'} shown</span>
        </div>

        <!-- Legend -->
        <div class="kpi-legend">
            <span><i class="kpi-swatch" style="background:#e4f4ea;border:1px solid #1f8a4c"></i>Meets target</span>
            <span><i class="kpi-swatch" style="background:#fbe7e4;border:1px solid #c23b2f"></i>Misses target</span>
            <span><i class="kpi-swatch" style="background:#f0f2f6;border:1px solid #dde3ec"></i>No actual yet</span>
            <span><b style="color:#c98a00">●</b> Has comments</span>
        </div>

        <!-- Main Content -->
        <div class="kpi-layout">
            <div id="kpi-main-content">
                ${kpiView === 'table' ? renderKPITable() : renderKPIChart()}
            </div>
            <div id="kpi-side-panel">
                ${renderKPISidePanel()}
            </div>
        </div>
    `;
}

// Get list of years with data
function kpiYearList() {
    let lo = KPI_CUR_Y - 2, hi = KPI_CUR_Y + 2;
    kpiMetrics.forEach(m => {
        Object.keys(m.values || {}).forEach(k => {
            const y = kpiParseKey(k).y;
            lo = Math.min(lo, y);
            hi = Math.max(hi, y);
        });
    });
    const ys = [];
    for (let y = lo; y <= hi; y++) ys.push(y);
    return ys;
}

// Render KPI table
function renderKPITable() {
    const keys = kpiRangeKeys();

    if (kpiMetrics.length === 0) {
        return `
            <div class="kpi-table-wrap p-8 text-center text-gray-500">
                No KPIs configured yet.
                ${authState.authenticated ? '<br><br><button onclick="openKPIDialog()" class="px-4 py-2 bg-blue-600 text-white rounded-lg">Add your first KPI</button>' : ''}
            </div>
        `;
    }

    // Group months by year for headers
    const years = [];
    keys.forEach(k => {
        const y = kpiParseKey(k).y;
        const last = years[years.length - 1];
        if (last && last.y === y) last.n++;
        else years.push({ y, n: 1 });
    });

    let html = `
        <div class="kpi-table-wrap">
            <table class="kpi-table">
                <thead>
                    <tr class="kpi-yr">
                        <th class="kpi-metric" rowspan="2" style="vertical-align:bottom">Metric</th>
                        ${years.map(y => `<th colspan="${y.n}">${y.y}</th>`).join('')}
                    </tr>
                    <tr class="kpi-mo">
                        ${keys.map(k => `<th>${KPI_MONTHS[kpiParseKey(k).m]}</th>`).join('')}
                    </tr>
                </thead>
                <tbody>
    `;

    kpiMetrics.forEach(met => {
        // Skip feeders if parent is collapsed
        if (met.parentId && kpiCollapsed[met.parentId]) return;

        const feeders = kpiFeedersOf(met.id);
        const isOpen = !kpiCollapsed[met.id];
        const foldBtn = feeders.length ? `
            <button class="kpi-fold" onclick="toggleKPICollapse(${met.id})">
                ${isOpen ? '▾ Hide' : '▸ Show'} ${feeders.length} feeder${feeders.length > 1 ? 's' : ''}
            </button>
        ` : '';

        const isFeeder = met.parentId && kpiGetMetric(met.parentId);
        const unitLabel = met.unit || (KPI_UOM[met.uom] || KPI_UOM.none).label;

        html += `
            <tr class="${isFeeder ? 'kpi-feeder' : ''}">
                <td class="kpi-metric" style="position:relative">
                    <span class="kpi-name" onclick="selectKPIMetric(${met.id})">${escapeHtml(met.name)}</span>
                    <span class="kpi-dir">${escapeHtml(unitLabel)} · ${met.direction === 'up' ? 'higher is better' : 'at or below target'}</span>
                    ${foldBtn}
                </td>
        `;

        keys.forEach(k => {
            const v = kpiGetValue(met, k);
            const st = kpiStatus(met, k);
            const comments = kpiGetComments(met, k);
            const isSel = kpiSel.metricId === met.id && kpiSel.key === k;

            html += `
                <td class="kpi-cell kpi-${st}${isSel ? ' kpi-selected' : ''}"
                    onclick="selectKPICell(${met.id}, '${k}')"
                    tabindex="0">
                    ${v.calc ? '<span class="kpi-fx">ƒ</span>' : ''}
                    ${comments.length ? `<span class="kpi-flag">${comments.length}</span>` : ''}
                    <span class="kpi-actual">${kpiFmtU(met, v.actual)}</span>
                    <span class="kpi-target">T ${kpiFmtU(met, v.target)}</span>
                </td>
            `;
        });

        html += '</tr>';
    });

    html += '</tbody></table></div>';
    return html;
}

// Render KPI chart view
function renderKPIChart() {
    const met = kpiGetMetric(kpiSel.metricId);
    if (!met) {
        return '<div class="p-8 text-center text-gray-500">Select a KPI to view its trend chart.</div>';
    }

    return `
        <div class="bg-white border border-gray-200 rounded-lg p-4">
            <div class="flex flex-wrap items-center justify-between gap-4 mb-4 pb-4 border-b">
                <div>
                    <select id="kpi-chart-select" onchange="onKPIChartSelect(this.value)" class="px-3 py-2 border border-gray-300 rounded-lg">
                        ${kpiMetrics.map(m => `<option value="${m.id}" ${m.id === kpiSel.metricId ? 'selected' : ''}>${m.parentId ? '↳ ' : ''}${escapeHtml(m.name)}</option>`).join('')}
                    </select>
                </div>
            </div>
            <div class="kpi-chart-container">
                <canvas id="kpi-chart-canvas"></canvas>
            </div>
            <p class="text-sm text-gray-500 mt-2">Point color shows hit/miss. Click a point to view that month.</p>
        </div>
    `;
}

// Initialize chart after render
function initKPIChart() {
    const canvas = document.getElementById('kpi-chart-canvas');
    if (!canvas) return;

    const met = kpiGetMetric(kpiSel.metricId);
    if (!met) return;

    const keys = kpiRangeKeys();
    const multiYear = kpiRange.y1 !== kpiRange.y2;

    const actuals = keys.map(k => kpiGetValue(met, k).actual);
    const targets = keys.map(k => kpiGetValue(met, k).target);
    const statuses = keys.map(k => kpiStatus(met, k));
    const hasComments = keys.map(k => kpiGetComments(met, k).length > 0);

    const ptColors = statuses.map(s => s === 'hit' ? '#1f8a4c' : s === 'miss' ? '#c23b2f' : '#5d6b80');
    const ptBorder = hasComments.map(c => c ? '#c98a00' : 'transparent');

    if (kpiChartInstance) {
        kpiChartInstance.destroy();
    }

    kpiChartInstance = new Chart(canvas, {
        type: 'line',
        data: {
            labels: keys.map(k => multiYear ? kpiKeyLabel(k, true) : KPI_MONTHS[kpiParseKey(k).m]),
            datasets: [
                {
                    label: 'Actual',
                    data: actuals,
                    borderColor: '#2f6fde',
                    pointBackgroundColor: ptColors,
                    pointBorderColor: ptBorder,
                    pointBorderWidth: 3,
                    pointRadius: hasComments.map(c => c ? 8 : 5),
                    pointHoverRadius: 9,
                    borderWidth: 2.5,
                    tension: 0.2,
                    spanGaps: false
                },
                {
                    label: 'Target',
                    data: targets,
                    borderColor: '#9ca3af',
                    borderDash: [6, 5],
                    pointRadius: 0,
                    borderWidth: 2,
                    stepped: 'middle',
                    spanGaps: false
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
                legend: { labels: { color: '#1b2333' } },
                tooltip: {
                    callbacks: {
                        title: items => kpiKeyLabel(keys[items[0].dataIndex]),
                        afterBody: items => {
                            const k = keys[items[0].dataIndex];
                            const comments = kpiGetComments(met, k);
                            return comments.map(c => '💬 ' + c.text);
                        }
                    }
                }
            },
            scales: {
                x: { ticks: { color: '#5d6b80', autoSkip: true, maxRotation: 0 }, grid: { display: false } },
                y: {
                    ticks: { color: '#5d6b80' },
                    grid: { color: '#dde3ec' },
                    title: { display: true, text: met.unit || '', color: '#5d6b80' }
                }
            },
            onClick: (e, els) => {
                if (els.length) {
                    selectKPICell(met.id, keys[els[0].index]);
                }
            }
        }
    });
}

// Render side panel
function renderKPISidePanel() {
    const met = kpiGetMetric(kpiSel.metricId);
    if (!met) {
        return `
            <div class="kpi-side-panel">
                <p class="text-gray-500">Select a KPI cell to view and edit details.</p>
            </div>
        `;
    }

    const k = kpiSel.key;
    const v = kpiGetValue(met, k);
    const st = kpiStatus(met, k);
    const comments = kpiGetComments(met, k);
    const unitLabel = met.unit || (KPI_UOM[met.uom] || KPI_UOM.none).label;

    const stText = st === 'hit' ? 'Meets target' : st === 'miss' ? 'Misses target' : 'No actual entered';

    return `
        <div class="kpi-side-panel">
            <div class="flex justify-between items-start mb-2">
                <h2 class="text-lg font-bold">${escapeHtml(met.name)}</h2>
                ${authState.authenticated ? `<button class="kpi-linkbtn" onclick="openKPIDialog(${met.id})">Edit KPI</button>` : ''}
            </div>
            <div class="kpi-context">${kpiKeyLabel(k)} · ${escapeHtml(unitLabel)}</div>

            ${v.calc ? renderKPICalcBox(met, k) : ''}

            <div class="kpi-vals-grid">
                <div>
                    <label class="block text-sm font-medium text-gray-700 mb-1">Target</label>
                    <input type="number" step="any" id="kpi-target-input" value="${v.target ?? ''}"
                        onchange="updateKPIValue(${met.id}, '${k}', 'target', this.value)"
                        class="w-full px-3 py-2 border border-gray-300 rounded-lg"
                        ${!authState.authenticated ? 'disabled' : ''}>
                </div>
                <div>
                    <label class="block text-sm font-medium text-gray-700 mb-1">${v.calc ? 'Actual (calculated)' : 'Actual'}</label>
                    <input type="number" step="any" id="kpi-actual-input" value="${v.actual != null ? Math.round(v.actual * 100) / 100 : ''}"
                        onchange="updateKPIValue(${met.id}, '${k}', 'actual', this.value)"
                        class="w-full px-3 py-2 border border-gray-300 rounded-lg"
                        ${v.calc || !authState.authenticated ? 'disabled' : ''}>
                </div>
            </div>

            <div class="kpi-status kpi-${st}">${stText}</div>

            <h3 class="text-sm font-medium text-gray-700 mb-2">Comments</h3>
            ${comments.length ? `
                <ul class="kpi-comments">
                    ${comments.map((c, i) => `
                        <li>
                            <div class="kpi-meta">
                                <span>${escapeHtml(c.author || '')}${c.author ? ' · ' : ''}${c.createdAt || ''}</span>
                                ${authState.authenticated ? `<button class="kpi-delete" onclick="deleteKPIComment(${met.id}, ${c.id})">Delete</button>` : ''}
                            </div>
                            ${escapeHtml(c.text)}
                        </li>
                    `).join('')}
                </ul>
            ` : '<p class="text-sm text-gray-500 mb-3">No comments for this month yet.</p>'}

            ${authState.authenticated ? `
                <div class="space-y-2">
                    <input type="text" id="kpi-comment-author" placeholder="Initials or team (optional)"
                        class="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm">
                    <textarea id="kpi-comment-text" placeholder="Add a comment..." rows="3"
                        class="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"></textarea>
                    <button onclick="addKPIComment(${met.id}, '${k}')" class="w-full px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700">
                        Add Comment
                    </button>
                </div>
            ` : ''}
        </div>
    `;
}

// Render calculation info box
function renderKPICalcBox(met, k) {
    const ci = kpiCalcInfo(met, k);
    if (!ci) return '';

    const method = KPI_CALC[ci.method] || KPI_CALC.pct;
    const parts = ci.parts.map(p => `${escapeHtml(p.met.name)} ${kpiFmtU(p.met, p.a)}`);
    const eq = ci.method === 'avg' ? `average(${parts.join(', ')})` : parts.join(` ${method.sym} `);

    return `
        <div class="kpi-calcbox">
            <div class="kpi-calc-title">Calculated from feeders · ${method.label}</div>
            <div class="kpi-calc-eq">${eq} = ${ci.ready ? `<b>${kpiFmtU(met, ci.value)}</b>` : '?'}</div>
            ${!ci.ready ? `<div class="kpi-calc-wait">Waiting on feeder actuals.</div>` : ''}
        </div>
    `;
}

// Event handlers
function setKPIView(view) {
    kpiView = view;
    renderKPIs();
    if (view === 'chart') {
        setTimeout(initKPIChart, 100);
    }
}

function selectKPICell(metricId, key) {
    kpiSel.metricId = metricId;
    kpiSel.key = key;

    // Update table selection
    document.querySelectorAll('.kpi-cell.kpi-selected').forEach(el => el.classList.remove('kpi-selected'));
    const cell = document.querySelector(`.kpi-cell[onclick*="${metricId}, '${key}'"]`);
    if (cell) cell.classList.add('kpi-selected');

    // Update side panel
    document.getElementById('kpi-side-panel').innerHTML = renderKPISidePanel();
}

function selectKPIMetric(id) {
    kpiSel.metricId = id;
    document.getElementById('kpi-side-panel').innerHTML = renderKPISidePanel();
}

function toggleKPICollapse(id) {
    kpiCollapsed[id] = !kpiCollapsed[id];
    document.getElementById('kpi-main-content').innerHTML = kpiView === 'table' ? renderKPITable() : renderKPIChart();
}

function onKPIChartSelect(id) {
    kpiSel.metricId = parseInt(id);
    initKPIChart();
    document.getElementById('kpi-side-panel').innerHTML = renderKPISidePanel();
}

function applyKPIPreset(p) {
    kpiPreset = p;
    if (p === 'year') kpiRange = { y1: KPI_CUR_Y, m1: 0, y2: KPI_CUR_Y, m2: 11 };
    if (p === 'ytd') kpiRange = { y1: KPI_CUR_Y, m1: 0, y2: KPI_CUR_Y, m2: KPI_CUR_M };
    if (p === 'l12') {
        let m = KPI_CUR_M - 11, y = KPI_CUR_Y;
        while (m < 0) { m += 12; y--; }
        kpiRange = { y1: y, m1: m, y2: KPI_CUR_Y, m2: KPI_CUR_M };
    }
    renderKPIs();
    if (kpiView === 'chart') setTimeout(initKPIChart, 100);
}

function onKPIRangeChange() {
    const y1 = parseInt(document.getElementById('kpi-y1').value);
    const m1 = parseInt(document.getElementById('kpi-m1').value);
    const y2 = parseInt(document.getElementById('kpi-y2').value);
    const m2 = parseInt(document.getElementById('kpi-m2').value);

    // Validate range
    if (y1 > y2 || (y1 === y2 && m1 > m2)) {
        showToast('Invalid date range', 'error');
        return;
    }

    kpiRange = { y1, m1, y2, m2 };
    kpiPreset = 'custom';
    renderKPIs();
    if (kpiView === 'chart') setTimeout(initKPIChart, 100);
}

// CRUD operations
async function updateKPIValue(metricId, yearMonth, field, value) {
    try {
        const data = { yearMonth };
        data[field] = value === '' ? null : parseFloat(value);

        const response = await fetch(`${API}/api/kpis/${metricId}/values`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data)
        });

        if (await handleApiError(response)) return;
        if (!response.ok) throw new Error('Failed to update value');

        // Update local state
        const met = kpiGetMetric(metricId);
        if (!met.values) met.values = {};
        if (!met.values[yearMonth]) met.values[yearMonth] = {};
        met.values[yearMonth][field] = data[field];

        // Re-render
        document.getElementById('kpi-main-content').innerHTML = kpiView === 'table' ? renderKPITable() : renderKPIChart();
        document.getElementById('kpi-side-panel').innerHTML = renderKPISidePanel();
        if (kpiView === 'chart') setTimeout(initKPIChart, 100);

        showToast('Value updated', 'success');
    } catch (err) {
        showToast('Failed to update value', 'error');
        console.error(err);
    }
}

async function addKPIComment(metricId, yearMonth) {
    const textEl = document.getElementById('kpi-comment-text');
    const authorEl = document.getElementById('kpi-comment-author');
    const text = textEl?.value.trim();

    if (!text) {
        textEl?.focus();
        return;
    }

    try {
        const response = await fetch(`${API}/api/kpis/${metricId}/comments`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                yearMonth,
                text,
                author: authorEl?.value.trim() || null
            })
        });

        if (await handleApiError(response)) return;
        if (!response.ok) throw new Error('Failed to add comment');

        const comment = await response.json();

        // Update local state
        const met = kpiGetMetric(metricId);
        if (!met.comments) met.comments = {};
        if (!met.comments[yearMonth]) met.comments[yearMonth] = [];
        met.comments[yearMonth].push(comment);

        // Re-render
        document.getElementById('kpi-main-content').innerHTML = kpiView === 'table' ? renderKPITable() : renderKPIChart();
        document.getElementById('kpi-side-panel').innerHTML = renderKPISidePanel();

        showToast('Comment added', 'success');
    } catch (err) {
        showToast('Failed to add comment', 'error');
        console.error(err);
    }
}

async function deleteKPIComment(metricId, commentId) {
    if (!confirm('Delete this comment?')) return;

    try {
        const response = await fetch(`${API}/api/kpis/${metricId}/comments/${commentId}`, {
            method: 'DELETE'
        });

        if (await handleApiError(response)) return;
        if (!response.ok) throw new Error('Failed to delete comment');

        // Reload to refresh state
        await loadKPIs();
        document.getElementById('kpi-main-content').innerHTML = kpiView === 'table' ? renderKPITable() : renderKPIChart();
        document.getElementById('kpi-side-panel').innerHTML = renderKPISidePanel();

        showToast('Comment deleted', 'success');
    } catch (err) {
        showToast('Failed to delete comment', 'error');
        console.error(err);
    }
}

// KPI Dialog for adding/editing
function openKPIDialog(id = null) {
    const met = id ? kpiGetMetric(id) : null;
    const title = met ? 'Edit KPI' : 'Add KPI';

    const html = `
        <div id="kpi-dialog-overlay" class="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
            <div class="bg-white rounded-lg p-6 w-full max-w-lg max-h-[90vh] overflow-y-auto">
                <div class="flex justify-between items-center mb-4">
                    <h3 class="text-xl font-bold">${title}</h3>
                    <button onclick="closeKPIDialog()" class="text-gray-500 hover:text-gray-700">
                        <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path>
                        </svg>
                    </button>
                </div>

                <form id="kpi-form" onsubmit="saveKPI(event, ${id || 'null'})">
                    <div class="space-y-4">
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">KPI Name</label>
                            <input type="text" id="kpi-name" required value="${met ? escapeHtml(met.name) : ''}"
                                class="w-full px-3 py-2 border border-gray-300 rounded-lg">
                        </div>

                        <div class="grid grid-cols-2 gap-4">
                            <div>
                                <label class="block text-sm font-medium text-gray-700 mb-1">Unit Label</label>
                                <input type="text" id="kpi-unit" value="${met ? escapeHtml(met.unit || '') : ''}"
                                    placeholder="e.g., FPY, seconds"
                                    class="w-full px-3 py-2 border border-gray-300 rounded-lg">
                            </div>
                            <div>
                                <label class="block text-sm font-medium text-gray-700 mb-1">Unit Type</label>
                                <select id="kpi-uom" class="w-full px-3 py-2 border border-gray-300 rounded-lg">
                                    ${Object.entries(KPI_UOM).map(([k, v]) => `<option value="${k}" ${met?.uom === k ? 'selected' : ''}>${v.label}</option>`).join('')}
                                </select>
                            </div>
                        </div>

                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Direction</label>
                            <div class="flex gap-4">
                                <label class="flex items-center">
                                    <input type="radio" name="kpi-direction" value="up" ${!met || met.direction === 'up' ? 'checked' : ''} class="mr-2">
                                    Higher is better
                                </label>
                                <label class="flex items-center">
                                    <input type="radio" name="kpi-direction" value="down" ${met?.direction === 'down' ? 'checked' : ''} class="mr-2">
                                    Lower is better
                                </label>
                            </div>
                        </div>

                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Description (optional)</label>
                            <textarea id="kpi-description" rows="2" class="w-full px-3 py-2 border border-gray-300 rounded-lg">${met ? escapeHtml(met.description || '') : ''}</textarea>
                        </div>

                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Parent KPI (for feeder rollup)</label>
                            <select id="kpi-parent" class="w-full px-3 py-2 border border-gray-300 rounded-lg">
                                <option value="">None (top-level KPI)</option>
                                ${kpiMetrics.filter(m => !m.parentId && (!met || m.id !== met.id)).map(m => `<option value="${m.id}" ${met?.parentId === m.id ? 'selected' : ''}>${escapeHtml(m.name)}</option>`).join('')}
                            </select>
                        </div>

                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Calculation Method</label>
                            <select id="kpi-calc" class="w-full px-3 py-2 border border-gray-300 rounded-lg">
                                ${Object.entries(KPI_CALC).map(([k, v]) => `<option value="${k}" ${met?.calcMethod === k ? 'selected' : ''}>${v.label}</option>`).join('')}
                            </select>
                        </div>
                    </div>

                    <div class="flex justify-between mt-6 pt-4 border-t">
                        ${met ? `<button type="button" onclick="deleteKPI(${met.id})" class="px-4 py-2 text-red-600 border border-red-600 rounded-lg hover:bg-red-50">Delete</button>` : '<div></div>'}
                        <div class="flex gap-3">
                            <button type="button" onclick="closeKPIDialog()" class="px-4 py-2 border border-gray-300 rounded-lg">Cancel</button>
                            <button type="submit" class="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700">Save</button>
                        </div>
                    </div>
                </form>
            </div>
        </div>
    `;

    document.body.insertAdjacentHTML('beforeend', html);
}

function closeKPIDialog() {
    document.getElementById('kpi-dialog-overlay')?.remove();
}

async function saveKPI(e, id) {
    e.preventDefault();

    const name = document.getElementById('kpi-name').value.trim();
    const unit = document.getElementById('kpi-unit').value.trim();
    const uom = document.getElementById('kpi-uom').value;
    const direction = document.querySelector('input[name="kpi-direction"]:checked').value;
    const description = document.getElementById('kpi-description').value.trim();
    const parentId = document.getElementById('kpi-parent').value || null;
    const calcMethod = document.getElementById('kpi-calc').value;

    if (!name) {
        showToast('KPI name is required', 'error');
        return;
    }

    const data = { name, unit, uom, direction, description, calcMethod };
    if (parentId) data.parentId = parseInt(parentId);

    try {
        const url = id ? `${API}/api/kpis/${id}` : `${API}/api/kpis`;
        const method = id ? 'PUT' : 'POST';

        const response = await fetch(url, {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data)
        });

        if (await handleApiError(response)) return;
        if (!response.ok) throw new Error('Failed to save KPI');

        closeKPIDialog();
        await loadKPIs();
        renderKPIs();
        if (kpiView === 'chart') setTimeout(initKPIChart, 100);

        showToast(id ? 'KPI updated' : 'KPI added', 'success');
    } catch (err) {
        showToast('Failed to save KPI', 'error');
        console.error(err);
    }
}

async function deleteKPI(id) {
    const met = kpiGetMetric(id);
    if (!confirm(`Delete "${met?.name}" and all its data? This cannot be undone.`)) return;

    try {
        const response = await fetch(`${API}/api/kpis/${id}`, { method: 'DELETE' });

        if (await handleApiError(response)) return;
        if (!response.ok) throw new Error('Failed to delete KPI');

        closeKPIDialog();
        kpiSel.metricId = null;
        await loadKPIs();
        renderKPIs();

        showToast('KPI deleted', 'success');
    } catch (err) {
        showToast('Failed to delete KPI', 'error');
        console.error(err);
    }
}

// CSV Export
function exportKPIsCSV() {
    const keys = kpiRangeKeys();
    const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;

    const lines = [['Metric', 'Unit', 'Direction', 'Year', 'Month', 'Target', 'Actual', 'Status', 'Comments'].join(',')];

    kpiMetrics.forEach(met => {
        keys.forEach(k => {
            const { y, m } = kpiParseKey(k);
            const v = kpiGetValue(met, k);
            const st = kpiStatus(met, k);
            const comments = kpiGetComments(met, k);

            lines.push([
                q(met.name),
                q(met.unit || ''),
                met.direction,
                y,
                KPI_MONTHS[m],
                v.target ?? '',
                v.actual != null ? Math.round(v.actual * 10000) / 10000 : '',
                st,
                q(comments.map(c => (c.author ? c.author + ': ' : '') + c.text).join(' | '))
            ].join(','));
        });
    });

    const blob = new Blob([lines.join('\n')], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `kpi_scorecard_${keys[0]}_to_${keys[keys.length - 1]}.csv`;
    a.click();

    showToast('CSV exported', 'success');
}
