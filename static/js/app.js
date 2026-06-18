// Application State
let state = {
    allNotes: [],
    filteredNotes: [],
    selectedTypeFilter: 'all',
    searchQuery: '',
    viewMode: 'timeline' // 'timeline' or 'grid'
};

// SVG Progress Ring calculations
const RING_RADIUS = 14;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

// DOM Elements
const DOM = {
    notesContainer: document.getElementById('notes-container'),
    btnRefresh: document.getElementById('btn-refresh'),
    refreshIcon: document.getElementById('refresh-icon'),
    loadingState: document.getElementById('loading-state'),
    errorState: document.getElementById('error-state'),
    errorMessage: document.getElementById('error-message'),
    emptyState: document.getElementById('empty-state'),
    btnRetry: document.getElementById('btn-retry'),
    btnResetFilters: document.getElementById('btn-reset-filters'),
    
    // Search & Filter
    searchInput: document.getElementById('search-input'),
    searchClear: document.getElementById('search-clear'),
    filterPillsContainer: document.getElementById('filter-pills-container'),
    
    // Stats
    statTotal: document.getElementById('stat-total'),
    statFeatures: document.getElementById('stat-features'),
    statIssues: document.getElementById('stat-issues'),
    statAnnouncements: document.getElementById('stat-announcements'),
    
    // View Toggles
    viewTimeline: document.getElementById('view-timeline'),
    viewGrid: document.getElementById('view-grid'),
    feedCountBadge: document.getElementById('feed-count-badge'),
    
    // Tweet Modal
    tweetModal: document.getElementById('tweet-overlay'), // will bind to 'tweet-modal'
    tweetEditor: document.getElementById('tweet-editor'),
    modalClose: document.getElementById('modal-close'),
    charProgressCircle: document.getElementById('char-progress-circle'),
    charCount: document.getElementById('char-count'),
    quickInsertsContainer: document.getElementById('quick-inserts-container'),
    quickLinksList: document.getElementById('quick-links-list'),
    btnCopyTweet: document.getElementById('btn-copy-tweet'),
    btnPublishTweet: document.getElementById('btn-publish-tweet'),
    toastContainer: document.getElementById('toast-container')
};

// Custom DOM adjustments
DOM.tweetModal = document.getElementById('tweet-modal');

// Initialize App
document.addEventListener('DOMContentLoaded', () => {
    setupEventListeners();
    fetchNotes();
    initProgressRing();
});

// Setup Progress Ring
function initProgressRing() {
    if (DOM.charProgressCircle) {
        DOM.charProgressCircle.style.strokeDasharray = `${RING_CIRCUMFERENCE} ${RING_CIRCUMFERENCE}`;
        DOM.charProgressCircle.style.strokeDashoffset = RING_CIRCUMFERENCE;
    }
}

// Event Listeners Setup
function setupEventListeners() {
    // Refresh & Retry
    DOM.btnRefresh.addEventListener('click', () => fetchNotes(true));
    DOM.btnRetry.addEventListener('click', () => fetchNotes(true));
    DOM.btnResetFilters.addEventListener('click', resetFilters);
    
    // Search
    DOM.searchInput.addEventListener('input', handleSearch);
    DOM.searchClear.addEventListener('click', () => {
        DOM.searchInput.value = '';
        DOM.searchClear.style.display = 'none';
        state.searchQuery = '';
        filterAndRender();
    });
    
    // View toggles
    DOM.viewTimeline.addEventListener('click', () => setViewMode('timeline'));
    DOM.viewGrid.addEventListener('click', () => setViewMode('grid'));
    
    // Modal
    DOM.modalClose.addEventListener('click', closeTweetModal);
    DOM.tweetModal.addEventListener('click', (e) => {
        if (e.target === DOM.tweetModal) closeTweetModal();
    });
    
    DOM.tweetEditor.addEventListener('input', updateTweetCharacterCount);
    DOM.btnCopyTweet.addEventListener('click', copyTweetToClipboard);
    DOM.btnPublishTweet.addEventListener('click', handlePublishTweet);
}

// Toast Notifications
function showToast(message, type = 'success') {
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    
    let iconClass = 'fa-circle-check';
    if (type === 'error') iconClass = 'fa-circle-xmark';
    if (type === 'warning') iconClass = 'fa-triangle-exclamation';
    
    toast.innerHTML = `
        <i class="fa-solid ${iconClass}"></i>
        <span>${message}</span>
    `;
    
    DOM.toastContainer.appendChild(toast);
    
    setTimeout(() => {
        toast.style.animation = 'toast-slide-in 0.3s cubic-bezier(0.16, 1, 0.3, 1) reverse forwards';
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}

// Fetch Notes from API
async function fetchNotes(refresh = false) {
    toggleLoading(true);
    
    try {
        const response = await fetch(`/api/notes?refresh=${refresh}`);
        if (!response.ok) {
            throw new Error(`HTTP Error ${response.status}`);
        }
        
        const data = await response.json();
        
        if (data.status === 'error') {
            throw new Error(data.message);
        }
        
        if (data.status === 'warning') {
            showToast(data.message, 'warning');
        }
        
        state.allNotes = data.notes || [];
        updateAnalytics();
        renderFilterPills();
        filterAndRender();
        
        if (refresh && data.status === 'success') {
            showToast('Release notes updated successfully!');
        }
    } catch (error) {
        console.error('Fetch Error:', error);
        DOM.errorMessage.textContent = error.message || 'Check your server logs or network connection.';
        DOM.notesContainer.innerHTML = '';
        DOM.loadingState.style.display = 'none';
        DOM.errorState.style.display = 'flex';
        DOM.emptyState.style.display = 'none';
    } finally {
        toggleLoading(false);
    }
}

// Toggle Loading Indicator
function toggleLoading(isLoading) {
    if (isLoading) {
        DOM.loadingState.style.display = 'flex';
        DOM.errorState.style.display = 'none';
        DOM.emptyState.style.display = 'none';
        DOM.notesContainer.style.opacity = '0.3';
        DOM.btnRefresh.disabled = true;
        DOM.refreshIcon.classList.add('spinning');
    } else {
        DOM.loadingState.style.display = 'none';
        DOM.notesContainer.style.opacity = '1';
        DOM.btnRefresh.disabled = false;
        DOM.refreshIcon.classList.remove('spinning');
    }
}

// Update Analytics
function updateAnalytics() {
    const total = state.allNotes.length;
    const features = state.allNotes.filter(n => n.type.toLowerCase() === 'feature').length;
    const issues = state.allNotes.filter(n => {
        const t = n.type.toLowerCase();
        return t === 'issue' || t === 'bug fix' || t === 'fix' || t === 'critical';
    }).length;
    const announcements = state.allNotes.filter(n => n.type.toLowerCase() === 'announcement').length;
    
    DOM.statTotal.textContent = total;
    DOM.statFeatures.textContent = features;
    DOM.statIssues.textContent = issues;
    DOM.statAnnouncements.textContent = announcements;
}

// Render Type Filter Pills Dynamically
function renderFilterPills() {
    // Count types
    const counts = { all: state.allNotes.length };
    state.allNotes.forEach(note => {
        const type = note.type.toLowerCase();
        counts[type] = (counts[type] || 0) + 1;
    });
    
    // Sort types (putting Feature and Issue first, then alphabetical)
    const allTypes = Object.keys(counts).filter(t => t !== 'all').sort((a, b) => {
        if (a === 'feature') return -1;
        if (b === 'feature') return 1;
        if (a === 'issue') return -1;
        if (b === 'issue') return 1;
        return a.localeCompare(b);
    });
    
    DOM.filterPillsContainer.innerHTML = '';
    
    // All Pill
    const allPill = createPill('all', 'All', counts.all);
    DOM.filterPillsContainer.appendChild(allPill);
    
    // Type Pills
    allTypes.forEach(type => {
        const label = type.charAt(0).toUpperCase() + type.slice(1);
        const pill = createPill(type, label, counts[type]);
        DOM.filterPillsContainer.appendChild(pill);
    });
}

function createPill(type, label, count) {
    const pill = document.createElement('button');
    pill.className = `filter-pill ${type}`;
    if (state.selectedTypeFilter === type) {
        pill.classList.add('active');
    }
    
    let iconClass = 'fa-tag';
    if (type === 'all') iconClass = 'fa-layer-group';
    else if (type === 'feature') iconClass = 'fa-circle-plus';
    else if (type === 'issue') iconClass = 'fa-circle-exclamation';
    else if (type === 'announcement') iconClass = 'fa-bullhorn';
    else if (type === 'deprecation') iconClass = 'fa-circle-minus';
    
    pill.innerHTML = `
        <i class="fa-solid ${iconClass}"></i>
        <span>${label}</span>
        <span class="pill-count">${count}</span>
    `;
    
    pill.addEventListener('click', () => {
        // Toggle active status
        document.querySelectorAll('.filter-pill').forEach(p => p.classList.remove('active'));
        pill.classList.add('active');
        state.selectedTypeFilter = type;
        filterAndRender();
    });
    
    return pill;
}

// Search and Filter notes
function handleSearch(e) {
    state.searchQuery = e.target.value.toLowerCase().strip();
    DOM.searchClear.style.display = state.searchQuery ? 'block' : 'none';
    filterAndRender();
}

// Strip text extension for compatibility helper
if (!String.prototype.strip) {
    String.prototype.strip = function() {
        return this.trim();
    };
}

function filterAndRender() {
    state.filteredNotes = state.allNotes.filter(note => {
        // Apply Type Filter
        if (state.selectedTypeFilter !== 'all' && note.type.toLowerCase() !== state.selectedTypeFilter) {
            return false;
        }
        
        // Apply Search Filter
        if (state.searchQuery) {
            const matchesSearch = 
                note.date.toLowerCase().includes(state.searchQuery) ||
                note.type.toLowerCase().includes(state.searchQuery) ||
                note.text.toLowerCase().includes(state.searchQuery);
            if (!matchesSearch) return false;
        }
        
        return true;
    });
    
    renderFeed();
}

// Reset filters helper
function resetFilters() {
    DOM.searchInput.value = '';
    DOM.searchClear.style.display = 'none';
    state.searchQuery = '';
    state.selectedTypeFilter = 'all';
    
    document.querySelectorAll('.filter-pill').forEach(p => p.classList.remove('active'));
    const allPill = document.querySelector('.filter-pill.all');
    if (allPill) allPill.classList.add('active');
    
    filterAndRender();
}

// Toggle between Timeline and Grid view
function setViewMode(mode) {
    if (state.viewMode === mode) return;
    
    state.viewMode = mode;
    if (mode === 'timeline') {
        DOM.viewTimeline.classList.add('active');
        DOM.viewGrid.classList.remove('active');
        DOM.notesContainer.className = 'notes-container timeline-view';
    } else {
        DOM.viewTimeline.classList.remove('active');
        DOM.viewGrid.classList.add('active');
        DOM.notesContainer.className = 'notes-container grid-view';
    }
    renderFeed();
}

// Render the Changelog stream
function renderFeed() {
    DOM.notesContainer.innerHTML = '';
    
    if (state.filteredNotes.length === 0) {
        DOM.emptyState.style.display = 'flex';
        DOM.feedCountBadge.textContent = 'Showing 0 updates';
        return;
    }
    
    DOM.emptyState.style.display = 'none';
    DOM.feedCountBadge.textContent = `Showing ${state.filteredNotes.length} update${state.filteredNotes.length > 1 ? 's' : ''}`;
    
    if (state.viewMode === 'timeline') {
        // Group notes by date in timeline view
        const grouped = groupNotesByDate(state.filteredNotes);
        
        Object.keys(grouped).forEach(date => {
            const groupDiv = document.createElement('div');
            groupDiv.className = 'timeline-group';
            
            // Header for group
            const header = document.createElement('div');
            header.className = 'timeline-date-header';
            header.innerHTML = `
                <div class="timeline-dot"></div>
                <div class="timeline-date-text">${date}</div>
            `;
            groupDiv.appendChild(header);
            
            // Container for group note cards
            const itemsContainer = document.createElement('div');
            itemsContainer.className = 'timeline-group-items';
            
            grouped[date].forEach(note => {
                const card = createNoteCard(note);
                itemsContainer.appendChild(card);
            });
            
            groupDiv.appendChild(itemsContainer);
            DOM.notesContainer.appendChild(groupDiv);
        });
    } else {
        // Grid layout (flat list of cards)
        state.filteredNotes.forEach(note => {
            const card = createNoteCard(note, true); // displayDate inline
            DOM.notesContainer.appendChild(card);
        });
    }
}

// Group notes by date helper
function groupNotesByDate(notes) {
    const groups = {};
    notes.forEach(note => {
        if (!groups[note.date]) {
            groups[note.date] = [];
        }
        groups[note.date].push(note);
    });
    return groups;
}

// Create single note card DOM Element
function createNoteCard(note, includeDateInline = false) {
    const card = document.createElement('article');
    const cleanType = note.type.toLowerCase().replace(/\s+/g, '-');
    card.className = `note-card card-${cleanType}`;
    
    let typeIcon = 'fa-tag';
    if (cleanType === 'feature') typeIcon = 'fa-circle-plus';
    else if (cleanType === 'issue') typeIcon = 'fa-circle-exclamation';
    else if (cleanType === 'announcement') typeIcon = 'fa-bullhorn';
    else if (cleanType === 'deprecation') typeIcon = 'fa-circle-minus';
    
    // Subtitle displays inline date if view mode is grid
    const dateSubHTML = includeDateInline 
        ? `<span class="card-date-inline"><i class="fa-regular fa-calendar"></i> ${note.date}</span>` 
        : '';
        
    card.innerHTML = `
        <div class="card-header">
            <span class="tag-badge badge-${cleanType}">
                <i class="fa-solid ${typeIcon}"></i> ${note.type}
            </span>
            ${dateSubHTML}
        </div>
        <div class="card-body">
            ${note.body}
        </div>
        <div class="card-actions">
            ${note.source_link ? `
                <a href="${note.source_link}" target="_blank" class="card-source-link">
                    <i class="fa-solid fa-arrow-up-right-from-square"></i> Source Docs
                </a>
            ` : '<span></span>'}
            <button class="btn btn-card-tweet" data-note-id="${note.id}">
                <i class="fa-brands fa-x-twitter"></i> Tweet Update
            </button>
        </div>
    `;
    
    // Bind Tweet Composer click event
    const btnTweet = card.querySelector('.btn-card-tweet');
    btnTweet.addEventListener('click', () => openTweetModal(note));
    
    return card;
}

// --- Tweet Composer Functions ---

let activeDraftNote = null;

// Opens Tweet Composer
function openTweetModal(note) {
    activeDraftNote = note;
    DOM.tweetModal.style.display = 'flex';
    document.body.style.overflow = 'hidden'; // Lock background scroll
    
    // Formulate initial tweet draft
    const prefix = `BigQuery Release Note (${note.date}) - [${note.type}]:\n`;
    const suffix = `\n\nSource: ${note.source_link || 'https://cloud.google.com/bigquery/docs/release-notes'}`;
    const hashtag = " #BigQuery #GoogleCloud";
    
    const maxTextLen = 280 - prefix.length - suffix.length - hashtag.length;
    let mainText = note.text;
    if (mainText.length > maxTextLen) {
        mainText = mainText.substring(0, maxTextLen - 3) + "...";
    }
    
    const draftText = `${prefix}${mainText}${suffix}${hashtag}`;
    DOM.tweetEditor.value = draftText;
    
    // Quick insertion link section
    if (note.links && note.links.length > 0) {
        DOM.quickInsertsContainer.style.display = 'block';
        DOM.quickLinksList.innerHTML = '';
        
        note.links.forEach((link, idx) => {
            const btn = document.createElement('button');
            btn.className = 'btn-insert-link';
            btn.title = link.url;
            btn.innerHTML = `<i class="fa-solid fa-link"></i> ${link.text}`;
            btn.addEventListener('click', () => insertLinkIntoTweet(link.url));
            DOM.quickLinksList.appendChild(btn);
        });
    } else {
        DOM.quickInsertsContainer.style.display = 'none';
    }
    
    updateTweetCharacterCount();
    DOM.tweetEditor.focus();
}

function closeTweetModal() {
    DOM.tweetModal.style.display = 'none';
    document.body.style.overflow = 'auto'; // Unlock scroll
    activeDraftNote = null;
}

// Append quick link text at the cursor or the end of textarea
function insertLinkIntoTweet(url) {
    const text = DOM.tweetEditor.value;
    const start = DOM.tweetEditor.selectionStart;
    const end = DOM.tweetEditor.selectionEnd;
    
    const insertStr = ` ${url}`;
    
    let newText = "";
    if (start || start === 0) {
        newText = text.substring(0, start) + insertStr + text.substring(end, text.length);
        DOM.tweetEditor.value = newText;
        // Move cursor to end of insertion
        DOM.tweetEditor.selectionStart = DOM.tweetEditor.selectionEnd = start + insertStr.length;
    } else {
        DOM.tweetEditor.value += insertStr;
    }
    
    updateTweetCharacterCount();
    DOM.tweetEditor.focus();
}

// Update live character limit and SVG circle offset
function updateTweetCharacterCount() {
    const text = DOM.tweetEditor.value;
    const length = text.length;
    const limit = 280;
    const remaining = limit - length;
    
    DOM.charCount.textContent = remaining;
    
    // Set colors & status depending on limits
    DOM.charCount.classList.remove('warning', 'error');
    if (remaining < 0) {
        DOM.charCount.classList.add('error');
        DOM.btnPublishTweet.classList.add('disabled');
        DOM.btnPublishTweet.style.pointerEvents = 'none';
        DOM.btnPublishTweet.style.opacity = '0.4';
    } else if (remaining <= 40) {
        DOM.charCount.classList.add('warning');
        DOM.btnPublishTweet.classList.remove('disabled');
        DOM.btnPublishTweet.style.pointerEvents = 'auto';
        DOM.btnPublishTweet.style.opacity = '1';
    } else {
        DOM.btnPublishTweet.classList.remove('disabled');
        DOM.btnPublishTweet.style.pointerEvents = 'auto';
        DOM.btnPublishTweet.style.opacity = '1';
    }
    
    // Update SVG Progress Ring
    if (DOM.charProgressCircle) {
        const ratio = Math.min(length / limit, 1);
        const offset = RING_CIRCUMFERENCE - (ratio * RING_CIRCUMFERENCE);
        DOM.charProgressCircle.style.strokeDashoffset = offset;
        
        // Set stroke color
        if (remaining < 0) {
            DOM.charProgressCircle.style.stroke = '#ef4444'; // Red
        } else if (remaining <= 40) {
            DOM.charProgressCircle.style.stroke = '#fbbf24'; // Yellow
        } else {
            DOM.charProgressCircle.style.stroke = '#1d9bf0'; // Twitter Blue
        }
    }
}

// Copy Text to Clipboard
function copyTweetToClipboard() {
    const text = DOM.tweetEditor.value;
    navigator.clipboard.writeText(text)
        .then(() => showToast('Draft copied to clipboard!'))
        .catch(err => {
            console.error('Clipboard copy failed:', err);
            showToast('Failed to copy to clipboard', 'error');
        });
}

// Handle opening Twitter share web intent
function handlePublishTweet(e) {
    const text = DOM.tweetEditor.value;
    if (text.length > 280) {
        e.preventDefault();
        showToast('Your tweet is too long. Please shorten it.', 'error');
        return;
    }
    
    const tweetUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
    DOM.btnPublishTweet.href = tweetUrl;
    
    // Close modal on successfully opening share intent tab
    setTimeout(() => {
        closeTweetModal();
    }, 500);
}
