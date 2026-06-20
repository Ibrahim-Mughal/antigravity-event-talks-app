document.addEventListener('DOMContentLoaded', () => {
    // App State
    let allNotes = [];
    let activeCategory = 'all';
    let searchQuery = '';
    let sortOrder = 'newest';
    let activeNoteToTweet = null;

    // DOM Elements
    const notesContainer = document.getElementById('notes-container');
    const loadingState = document.getElementById('loading-state');
    const errorState = document.getElementById('error-state');
    const emptyState = document.getElementById('empty-state');
    const errorMessageText = document.getElementById('error-message-text');
    const retryBtn = document.getElementById('retry-btn');
    const refreshButton = document.getElementById('refresh-button');
    const searchInput = document.getElementById('search-input');
    const sortSelect = document.getElementById('sort-select');
    
    // Cache UI Elements
    const cacheIndicator = document.getElementById('cache-indicator');
    const cacheStatus = document.getElementById('cache-status');
    const lastUpdatedText = document.getElementById('last-updated-text');
    
    // Category Buttons and Count Badges
    const filterButtons = document.querySelectorAll('.filter-btn');
    const countAll = document.getElementById('count-all');
    const countFeature = document.getElementById('count-feature');
    const countAnnouncement = document.getElementById('count-announcement');
    const countDeprecation = document.getElementById('count-deprecation');
    const countIssue = document.getElementById('count-issue');

    // Tweet Drawer Elements
    const tweetDrawer = document.getElementById('tweet-drawer');
    const tweetDrawerOverlay = document.getElementById('tweet-drawer-overlay');
    const closeDrawerBtn = document.getElementById('close-drawer-btn');
    const cancelTweetBtn = document.getElementById('cancel-tweet-btn');
    const submitTweetBtn = document.getElementById('submit-tweet-btn');
    const tweetTextarea = document.getElementById('tweet-textarea');
    const charCounter = document.getElementById('char-counter');
    const previewText = document.getElementById('preview-text');
    const previewCardTitle = document.getElementById('preview-card-title');
    
    // Toast Container
    const toastContainer = document.getElementById('toast-container');

    // ----------------------------------------------------
    // API Fetching & Loading Functions
    // ----------------------------------------------------
    
    async function fetchReleaseNotes(forceRefresh = false) {
        setAppState('loading');
        
        if (forceRefresh) {
            refreshButton.classList.add('refreshing');
            refreshButton.disabled = true;
        }

        try {
            const response = await fetch(`/api/release-notes?refresh=${forceRefresh}`);
            const data = await response.json();
            
            if (data.success) {
                allNotes = data.notes;
                updateCacheStatus(data.cached, data.last_updated, data.warning);
                updateCounts();
                renderNotes();
            } else {
                throw new Error(data.error || 'Failed to fetch release notes.');
            }
        } catch (error) {
            console.error('Error fetching release notes:', error);
            setAppState('error', error.message || 'There was an issue loading the release notes feed.');
            updateCacheStatusError(error.message);
        } finally {
            if (forceRefresh) {
                refreshButton.classList.remove('refreshing');
                refreshButton.disabled = false;
                showToast('Feed refreshed successfully!', 'success');
            }
        }
    }

    // ----------------------------------------------------
    // UI Rendering Functions
    // ----------------------------------------------------

    function renderNotes() {
        // Apply category filter
        let filtered = allNotes.filter(note => {
            if (activeCategory === 'all') return true;
            return note.type_clean === activeCategory;
        });

        // Apply search query filter
        if (searchQuery) {
            const query = searchQuery.toLowerCase();
            filtered = filtered.filter(note => {
                return (
                    note.type.toLowerCase().includes(query) ||
                    note.date.toLowerCase().includes(query) ||
                    note.plain_text.toLowerCase().includes(query)
                );
            });
        }

        // Apply sorting
        filtered.sort((a, b) => {
            // Note date is like "June 17, 2026". Standard parsing:
            const dateA = new Date(a.date);
            const dateB = new Date(b.date);
            return sortOrder === 'newest' ? dateB - dateA : dateA - dateB;
        });

        // Render to container
        notesContainer.innerHTML = '';
        
        if (filtered.length === 0) {
            setAppState('empty');
            return;
        }
        
        setAppState('success');

        filtered.forEach(note => {
            const card = document.createElement('article');
            card.className = 'update-card';
            card.id = `card-${note.id}`;
            card.setAttribute('aria-labelledby', `title-${note.id}`);
            
            // Map icon for category
            let badgeClass = 'update';
            if (['feature', 'announcement', 'deprecation', 'issue'].includes(note.type_clean)) {
                badgeClass = note.type_clean;
            }

            card.innerHTML = `
                <div class="card-header">
                    <div class="card-meta-left">
                        <span class="badge ${badgeClass}" id="title-${note.id}">${note.type}</span>
                        <time class="card-date" datetime="${new Date(note.date).toISOString().split('T')[0]}">${note.date}</time>
                    </div>
                </div>
                <div class="card-content">
                    ${note.html}
                </div>
                <div class="card-actions">
                    <button class="action-btn copy-btn" data-link="${note.link}" aria-label="Copy direct link to this update">
                        <svg viewBox="0 0 24 24" width="16" height="16">
                            <path fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"/>
                        </svg>
                        Copy Link
                    </button>
                    <button class="action-btn tweet-btn-direct" data-id="${note.id}" aria-label="Tweet this update">
                        <svg viewBox="0 0 24 24" width="16" height="16" class="twitter-icon">
                            <path fill="currentColor" d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
                        </svg>
                        Tweet Update
                    </button>
                </div>
            `;
            
            notesContainer.appendChild(card);
        });

        // Attach action events dynamically
        document.querySelectorAll('.copy-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const link = btn.getAttribute('data-link');
                copyToClipboard(link);
            });
        });

        document.querySelectorAll('.tweet-btn-direct').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const id = btn.getAttribute('data-id');
                const note = allNotes.find(n => n.id === id);
                if (note) {
                    openTweetComposer(note);
                }
            });
        });
    }

    function updateCounts() {
        const counts = {
            all: allNotes.length,
            feature: 0,
            announcement: 0,
            deprecation: 0,
            issue: 0
        };

        allNotes.forEach(note => {
            if (counts.hasOwnProperty(note.type_clean)) {
                counts[note.type_clean]++;
            }
        });

        countAll.textContent = counts.all;
        countFeature.textContent = counts.feature;
        countAnnouncement.textContent = counts.announcement;
        countDeprecation.textContent = counts.deprecation;
        countIssue.textContent = counts.issue;
    }

    function updateCacheStatus(cached, lastUpdated, warning) {
        lastUpdatedText.textContent = `Updated: ${lastUpdated}`;
        
        if (warning) {
            cacheIndicator.className = 'status-indicator error';
            cacheStatus.textContent = 'Status: Fetch Warning';
            showToast(warning, 'error');
        } else if (cached) {
            cacheIndicator.className = 'status-indicator cached';
            cacheStatus.textContent = 'Status: Cached';
        } else {
            cacheIndicator.className = 'status-indicator fresh';
            cacheStatus.textContent = 'Status: Live';
        }
    }

    function updateCacheStatusError(errMessage) {
        cacheIndicator.className = 'status-indicator error';
        cacheStatus.textContent = 'Status: Offline';
    }

    // ----------------------------------------------------
    // Drawer & Tweet Composer
    // ----------------------------------------------------

    function openTweetComposer(note) {
        activeNoteToTweet = note;
        
        // Draft format: New #BigQuery [Type] ([Date]): [SummaryText] [Link]
        const header = `New #BigQuery ${note.type} (${note.date}):\n\n`;
        const linkText = `\n\nRead more: ${note.link}`;
        const maxSummaryLen = 280 - header.length - linkText.length - 5; // buffer
        
        let summaryText = note.plain_text;
        if (summaryText.length > maxSummaryLen) {
            summaryText = summaryText.substring(0, maxSummaryLen) + '...';
        }
        
        const fullTweetText = `${header}${summaryText}${linkText}`;
        tweetTextarea.value = fullTweetText;
        
        // Setup card preview
        previewCardTitle.textContent = `BigQuery Release notes - ${note.date}`;
        
        updateTweetPreview();
        
        // Slide out drawer
        tweetDrawerOverlay.classList.add('active');
        tweetDrawer.classList.add('active');
        document.body.style.overflow = 'hidden'; // prevent bg scroll
    }

    function closeTweetComposer() {
        tweetDrawerOverlay.classList.remove('active');
        tweetDrawer.classList.remove('active');
        document.body.style.overflow = '';
        activeNoteToTweet = null;
    }

    function updateTweetPreview() {
        const text = tweetTextarea.value;
        const length = text.length;
        
        // Update character counter
        charCounter.textContent = `${length} / 280`;
        
        // Colors for limits
        charCounter.className = 'char-counter';
        submitTweetBtn.disabled = false;
        
        if (length > 280) {
            charCounter.classList.add('danger');
            submitTweetBtn.disabled = true;
        } else if (length > 250) {
            charCounter.classList.add('warning');
        }
        
        // Update mock render
        previewText.textContent = text;
    }

    // ----------------------------------------------------
    // Event Listeners & Handlers
    // ----------------------------------------------------

    // Filters
    filterButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            filterButtons.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            activeCategory = btn.getAttribute('data-category');
            renderNotes();
        });
    });

    // Search input (with debounce)
    let searchDebounceTimeout;
    searchInput.addEventListener('input', (e) => {
        clearTimeout(searchDebounceTimeout);
        searchDebounceTimeout = setTimeout(() => {
            searchQuery = e.target.value;
            renderNotes();
        }, 150);
    });

    // Sort order select
    sortSelect.addEventListener('change', (e) => {
        sortOrder = e.target.value;
        renderNotes();
    });

    // Refresh button
    refreshButton.addEventListener('click', () => {
        fetchReleaseNotes(true);
    });

    // Retry error button
    retryBtn.addEventListener('click', () => {
        fetchReleaseNotes(false);
    });

    // Drawer close handlers
    closeDrawerBtn.addEventListener('click', closeTweetComposer);
    cancelTweetBtn.addEventListener('click', closeTweetComposer);
    tweetDrawerOverlay.addEventListener('click', closeTweetComposer);

    // Textarea input
    tweetTextarea.addEventListener('input', updateTweetPreview);

    // Submit Tweet Button
    submitTweetBtn.addEventListener('click', () => {
        const text = tweetTextarea.value;
        if (text.length > 280) {
            showToast('Tweet content exceeds the 280-character limit!', 'error');
            return;
        }
        
        const encodedText = encodeURIComponent(text);
        const twitterIntentUrl = `https://twitter.com/intent/tweet?text=${encodedText}`;
        
        window.open(twitterIntentUrl, '_blank');
        closeTweetComposer();
        showToast('Redirected to X/Twitter composer!', 'success');
    });

    // ----------------------------------------------------
    // Helper Utilities
    // ----------------------------------------------------

    function setAppState(state, errorMessage = "") {
        // States: 'loading', 'error', 'empty', 'success'
        loadingState.classList.toggle('hidden', state !== 'loading');
        errorState.classList.toggle('hidden', state !== 'error');
        emptyState.classList.toggle('hidden', state !== 'empty');
        notesContainer.classList.toggle('hidden', state !== 'success');
        
        if (state === 'error' && errorMessage) {
            errorMessageText.textContent = errorMessage;
        }
    }

    function copyToClipboard(text) {
        if (navigator.clipboard) {
            navigator.clipboard.writeText(text).then(() => {
                showToast('Link copied to clipboard!', 'success');
            }).catch(err => {
                console.error('Could not copy link:', err);
                fallbackCopy(text);
            });
        } else {
            fallbackCopy(text);
        }
    }

    function fallbackCopy(text) {
        const textArea = document.createElement('textarea');
        textArea.value = text;
        textArea.style.position = 'fixed'; // prevent scrolling
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        try {
            document.execCommand('copy');
            showToast('Link copied to clipboard!', 'success');
        } catch (err) {
            showToast('Could not copy link.', 'error');
        }
        document.body.removeChild(textArea);
    }

    function showToast(message, type = 'success') {
        const toast = document.createElement('div');
        toast.className = `toast toast-${type}`;
        
        // Icon
        let iconSvg = '';
        if (type === 'success') {
            iconSvg = `<svg viewBox="0 0 24 24" width="16" height="16"><path fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" d="M5 13l4 4L19 7"/></svg>`;
        } else {
            iconSvg = `<svg viewBox="0 0 24 24" width="16" height="16"><path fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" d="M12 9v4m0 4h.01M12 2a10 10 0 110 20 10 10 0 010-20z"/></svg>`;
        }
        
        toast.innerHTML = `${iconSvg} <span>${message}</span>`;
        toastContainer.appendChild(toast);
        
        // Remove after timeout
        setTimeout(() => {
            toast.style.animation = 'toast-in 0.3s cubic-bezier(0.16, 1, 0.3, 1) reverse forwards';
            setTimeout(() => {
                toast.remove();
            }, 300);
        }, 3000);
    }

    // Initialize Page
    fetchReleaseNotes(false);
});
