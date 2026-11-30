import { supabase } from './supabaseClient.js';
import { checkUserRole, logout } from './auth.js';

const $ = (id) => document.getElementById(id);
let events = [];
let loaded = false;

function element(tag, text, className) {
    const node = document.createElement(tag);
    node.textContent = text;
    if (className) node.className = className;
    return node;
}

function timing(event) {
    const date = new Date(event.event_date);
    if (!event.event_date || Number.isNaN(date.getTime())) return 'unscheduled';
    return date >= new Date() ? 'upcoming' : 'past';
}

function formatDate(event) {
    return timing(event) === 'unscheduled' ? 'Not scheduled' : new Date(event.event_date).toLocaleString();
}

function points(event) {
    return Number.isFinite(Number(event.point_value)) ? Number(event.point_value) : 0;
}

function renderEvents() {
    const query = $('event-search').value.trim().toLowerCase();
    const filter = $('event-filter').value;
    const list = $('sponsor-event-list');
    list.replaceChildren();
    const matches = events.filter(event =>
        [event.title, event.location, event.description].some(value => String(value ?? '').toLowerCase().includes(query)) &&
        (filter === 'all' || timing(event) === filter)
    );
    $('event-count').textContent = loaded ? matches.length + ' of ' + events.length + ' events' : '';
    if (!loaded || !matches.length) {
        list.append(element('p', loaded ? 'No matching sponsored events.' : 'Event information is unavailable.', 'sponsor-muted'));
        return;
    }
    for (const event of matches) {
        const card = element('article', '', 'sponsor-card sponsor-event');
        card.append(
            element('span', timing(event), 'sponsor-badge'),
            element('h2', event.title || 'Untitled event'),
            element('p', 'Date: ' + formatDate(event)),
            element('p', 'Location: ' + (event.location || 'Not specified')),
            element('p', 'Point value: ' + points(event)),
            element('p', event.description || 'No description provided.')
        );
        list.append(card);
    }
}

function renderBars(container, entries) {
    container.replaceChildren();
    const max = Math.max(1, ...entries.map(([, count]) => count));
    for (const [label, count] of entries) {
        const bar = element('div', '', 'sponsor-bar');
        const heading = element('div', '', 'sponsor-bar-label');
        heading.append(element('span', label), element('strong', count));
        const track = element('div', '', 'sponsor-bar-track');
        const fill = element('div', '', 'sponsor-bar-fill');
        fill.style.width = (count / max * 100) + '%';
        track.append(fill);
        bar.append(heading, track);
        container.append(bar);
    }
    if (!entries.length) container.append(element('p', 'No scheduled events yet.', 'sponsor-muted'));
}

function renderReport() {
    const counts = { upcoming: 0, past: 0, unscheduled: 0 };
    const months = new Map();
    const rows = $('report-rows');
    rows.replaceChildren();
    for (const event of events) {
        const status = timing(event);
        counts[status]++;
        if (status !== 'unscheduled') {
            const date = new Date(event.event_date);
            const key = date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0');
            months.set(key, (months.get(key) || 0) + 1);
        }
        const row = document.createElement('tr');
        for (const value of [event.title, formatDate(event), event.location || '—', status, points(event)]) {
            row.append(element('td', value ?? '—'));
        }
        rows.append(row);
    }
    $('total-count').textContent = loaded ? events.length : '—';
    $('upcoming-count').textContent = loaded ? counts.upcoming : '—';
    $('past-count').textContent = loaded ? counts.past : '—';
    $('points-count').textContent = loaded ? events.reduce((sum, event) => sum + points(event), 0) : '—';
    renderBars($('event-breakdown'), loaded ? Object.entries(counts) : []);
    renderBars($('monthly-activity'), [...months.entries()].sort());
    $('export-report').disabled = !loaded || !events.length;
    if (!events.length) {
        const row = document.createElement('tr');
        const cell = element('td', loaded ? 'No events to report.' : 'Report unavailable.');
        cell.colSpan = 5;
        row.append(cell);
        rows.append(row);
    }
}

function csvCell(value) {
    let text = String(value ?? '');
    // Keep spreadsheet applications from interpreting user-created text as formulas.
    if (/^[\s]*[=+@-]/.test(text) || /^[\t\r\n]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
}

function downloadReport() {
    if (!loaded || !events.length) return;
    const data = [['Event', 'Date', 'Location', 'Timing', 'Point value'],
        ...events.map(event => [event.title, event.event_date, event.location, timing(event), points(event)])];
    const blob = new Blob([data.map(row => row.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'medwell-sponsored-events.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function loadEvents(orgId) {
    $('refresh-events').disabled = true;
    $('sponsor-status').textContent = 'Loading sponsored events…';
    loaded = false;
    events = [];
    renderEvents();
    renderReport();
    try {
        const { data, error } = await supabase.from('activities')
            .select('activity_id,title,description,event_date,location,point_value')
            .eq('sponsor_org_id', orgId)
            .order('event_date', { ascending: true });
        if (error) throw error;
        events = data ?? [];
        loaded = true;
        $('sponsor-status').textContent = 'Your organization’s sponsored events are up to date.';
    } catch {
        $('sponsor-status').textContent = 'Could not load sponsored events. Please try refreshing.';
    } finally {
        $('refresh-events').disabled = false;
        renderEvents();
        renderReport();
    }
}

async function init() {
    $('logout-btn').addEventListener('click', logout);
    document.querySelectorAll('.nav-tab').forEach(tab => {
        tab.addEventListener('click', () => {
            document.querySelectorAll('.nav-tab').forEach(button => {
                const active = button === tab;
                button.classList.toggle('active', active);
                button.setAttribute('aria-selected', String(active));
                button.tabIndex = active ? 0 : -1;
                $(button.dataset.target).classList.toggle('active', active);
            });
        });
    });
    $('event-search').addEventListener('input', renderEvents);
    $('event-filter').addEventListener('change', renderEvents);
    $('export-report').addEventListener('click', downloadReport);
    try {
        const user = await checkUserRole('sponsor');
        if (!user) return;
        if (!user.org_id) {
            $('org-name').textContent = 'Not assigned';
            $('sponsor-status').textContent = 'Your account has no assigned organization. Contact an administrator.';
            return;
        }
        const { data: org } = await supabase.from('organizations')
            .select('org_name').eq('org_id', user.org_id).maybeSingle();
        $('org-name').textContent = org?.org_name || 'Your organization';
        $('sponsor-dashboard').hidden = false;
        $('refresh-events').addEventListener('click', () => loadEvents(user.org_id));
        await loadEvents(user.org_id);
    } catch {
        $('sponsor-status').textContent = 'Unable to initialize the sponsor portal. Please reload.';
    }
}

init();
