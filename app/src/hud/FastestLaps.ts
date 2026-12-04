import type { DataOf, LapDelta, RecordSectors, SectorColour, SectorView } from '~/protocol';

type Times = DataOf<'evt:view', 'times'>;

// Open / closed of the live delta list, remembered in this browser only.
const OPEN_KEY = 'formulai.liveDeltaOpen';
// The WR / SESSION rows' sectors open (a click on the row), each on its own.
const WR_SECTORS_KEY = 'formulai.wrSectorsOpen';
const SESSION_SECTORS_KEY = 'formulai.sessionSectorsOpen';
const AHEAD = '#66bb6a';
const BEHIND = 'white';
const NONE = '#999';
// Sector colours, as F1 (the server picks them; `wr` = purple, underlined
// like WR pace). Not done yet: dark grey.
const SECTOR_COLORS: Record<SectorColour, string> = { wr: '#b44dff', purple: '#b44dff', green: '#22c55e', yellow: '#facc15' };
const SECTOR_NONE = '#4a4a4a';
// The tower's scroll box: about 16 rows + the followed car's sectors.
const LIST_MAX_HEIGHT_PX = 420;
// After the viewer scrolls the tower by hand, it stays there this long
// (from the last scroll) before following the followed car again.
const SCROLL_HOLD_MS = 10_000;

// The lap records on the watched stage, as the server chose them for the
// followed kart: the world record (none in a fast lobby), the session best
// (evt:view/times) and every car's live delta (the frame's `deltas`,
// worked out and sorted by the server). Dumb widget like StatsBox: the view
// hands it all; a click on a delta row asks the view to follow that car
// (`onFollow`, none → rows can't be clicked). Under the followed car's
// row (the rows: an F1 TV timing tower) its sectors, F1 style (`sectors`, from the frame): S1 / S2 / S3 with
// their times in their colours (the lap before dimmed until this lap's is
// done) and a strip of this lap's mini-sectors. Clicks act on
// pointerdown: the rows are drawn again up to 10× a second, so a full
// click (down + up) could end on a replaced row and be lost. The tower
// scrolls (many cars) in a box that stays put — only its rows are
// replaced, so the scroll position holds through the redraws — and it
// keeps the followed car's row (+ sectors) in view, except for
// SCROLL_HOLD_MS after the viewer scrolled it by hand.
export class FastestLaps {
    private rootEl: HTMLDivElement;
    private headEl: HTMLDivElement;
    private listEl: HTMLDivElement;
    private shown = '';
    private open = readOpen();
    private wrOpen = readFlag(WR_SECTORS_KEY, false);
    private sessionOpen = readFlag(SESSION_SECTORS_KEY, false);
    // Until when (performance.now ms) the tower stays where the viewer
    // scrolled it, not following the followed car.
    private heldUntil = 0;

    public constructor(private readonly onFollow: ((carId: string) => void) | null = null) {
        this.rootEl = document.createElement('div');
        Object.assign(this.rootEl.style, {
            backgroundColor: 'rgba(0, 0, 0, 0.7)',
            color: 'white',
            padding: '10px',
            borderRadius: '5px',
            fontFamily: 'monospace',
            fontSize: '13px',
            minWidth: '150px',
            marginTop: '50px', // below the top-right buttons
            whiteSpace: 'pre',
            pointerEvents: 'auto', // the HUD layer ignores the mouse; the delta rows take clicks
        });
        this.headEl = document.createElement('div');
        this.listEl = document.createElement('div');
        Object.assign(this.listEl.style, {
            position: 'relative', // rows' offsetTop from the box
            maxHeight: `${LIST_MAX_HEIGHT_PX}px`,
            overflowY: 'auto',
            scrollbarWidth: 'thin',
            scrollbarColor: '#666 transparent',
            paddingRight: '2px',
        });
        this.rootEl.append(this.headEl, this.listEl);
        // Scrolled by hand (wheel / trackpad, touch, the scrollbar — a press
        // on the box itself, not a row) → stay there SCROLL_HOLD_MS after the
        // last one. A row press = follow that car → follow it at once.
        const hold = () => { this.heldUntil = performance.now() + SCROLL_HOLD_MS; };
        this.listEl.addEventListener('wheel', hold, { passive: true });
        this.listEl.addEventListener('touchmove', hold, { passive: true });
        this.listEl.addEventListener('pointerdown', e => {
            if (e.target === this.listEl) hold();
            else this.heldUntil = 0;
        });
    }

    public mount(parent: HTMLElement): void {
        parent.appendChild(this.rootEl);
    }

    public update(times: Pick<Times, 'session' | 'wr' | 'wrSectors' | 'sessionSectors'> | null, kart: string | null, carId: string | null, deltas: LapDelta[], sectors: SectorView | null = null): void {
        const text = JSON.stringify([times, kart, carId, deltas, sectors, this.open, this.wrOpen, this.sessionOpen]);
        if (text === this.shown) return;
        this.shown = text;
        const title = document.createElement('div');
        title.style.fontWeight = 'bold';
        title.style.marginBottom = '4px';
        title.textContent = `Lap records${kart ? ` · ${kart}` : ''}`;
        const rows = [title];
        // Click a record row: its sectors under it (WR: S1–S3 times; SESSION:
        // S1–S3 + minis against the WR), each row on its own.
        if (times?.wr !== undefined) {
            const wrSectors = times.wrSectors ?? null;
            rows.push(this.toggleable(recordRow('WR', times.wr, true, wrSectors ? this.wrOpen : null), !!wrSectors, () => {
                this.wrOpen = !this.wrOpen;
                writeFlag(WR_SECTORS_KEY, this.wrOpen);
            }));
            if (this.wrOpen && wrSectors) rows.push(wrSectorRow(wrSectors));
        }
        const sessionSectors = times?.sessionSectors ?? null;
        rows.push(this.toggleable(recordRow('SESSION', times?.session ?? null, false, sessionSectors ? this.sessionOpen : null), !!sessionSectors, () => {
            this.sessionOpen = !this.sessionOpen;
            writeFlag(SESSION_SECTORS_KEY, this.sessionOpen);
        }));
        if (this.sessionOpen && sessionSectors) rows.push(sessionSectorRows(sessionSectors));
        rows.push(this.deltaHeader());
        this.headEl.replaceChildren(...rows);
        const list: HTMLDivElement[] = [];
        let followedRow: HTMLDivElement | null = null;
        if (this.open) {
            for (const [i, d] of deltas.entries()) {
                const row = this.deltaRow(d, i + 1, d.carId === carId);
                list.push(row);
                if (d.carId === carId) followedRow = row;
                if (d.carId === carId && sectors) list.push(sectorRows(sectors));
            }
        }
        this.listEl.replaceChildren(...list);
        this.listEl.style.display = list.length ? 'block' : 'none';
        // The followed car stays in view: its row + sectors, scrolled as
        // little as needed when it would leave the box (it moves up and down
        // the tower as the deltas change).
        if (followedRow && performance.now() >= this.heldUntil) {
            const box = this.listEl;
            const below = followedRow.nextElementSibling as HTMLElement | null;
            const top = followedRow.offsetTop - 4;
            const end = (sectors && below ? below.offsetTop + below.offsetHeight : followedRow.offsetTop + followedRow.offsetHeight) + 4;
            if (top < box.scrollTop) box.scrollTop = Math.max(0, top);
            else if (end > box.scrollTop + box.clientHeight) box.scrollTop = end - box.clientHeight;
        }
    }

    public destroy(): void {
        this.rootEl.remove();
    }

    // A record row that opens / closes its sectors (pointerdown: rows are
    // redrawn often); nothing to show → not clickable.
    private toggleable(row: HTMLDivElement, can: boolean, toggle: () => void): HTMLDivElement {
        if (!can) return row;
        row.style.cursor = 'pointer';
        row.title = 'Show / hide its sectors';
        row.addEventListener('pointerdown', () => {
            toggle();
            this.shown = ''; // draw again at the next frame
        });
        return row;
    }

    // "▾ Live delta" — click to open / close the list.
    private deltaHeader(): HTMLDivElement {
        const header = document.createElement('div');
        header.textContent = `${this.open ? '▾' : '▸'} Live delta`;
        Object.assign(header.style, { marginTop: '8px', fontWeight: 'bold', cursor: 'pointer', userSelect: 'none' });
        header.addEventListener('pointerdown', () => {
            this.open = !this.open;
            writeOpen(this.open);
            this.shown = ''; // draw again at the next frame
        });
        return header;
    }

    // One row of the timing tower, F1 TV style: " 1 ▌ FAST  bot   −0.212"
    // — the place in the list (ahead first), the car's colour, its name in
    // caps + its client, the delta (green ahead, white behind, grey "–";
    // underlined on WR pace). The followed car's row is inverted (white,
    // dark text). Click → follow that car.
    private deltaRow(d: LapDelta, place: number, followed: boolean): HTMLDivElement {
        const row = document.createElement('div');
        Object.assign(row.style, {
            display: 'flex', alignItems: 'center', gap: '6px',
            padding: '2px 6px 2px 2px', marginTop: '2px', borderRadius: '2px',
            backgroundColor: followed ? '#f2f2f2' : 'rgba(255, 255, 255, 0.06)',
            color: followed ? '#111' : 'white',
        });
        const pos = document.createElement('span');
        pos.textContent = String(place).padStart(2);
        Object.assign(pos.style, { width: '2ch', textAlign: 'right', fontWeight: 'bold' });
        const stripe = document.createElement('span');
        Object.assign(stripe.style, { width: '4px', height: '14px', backgroundColor: d.color, borderRadius: '1px' });
        const name = document.createElement('span');
        name.textContent = d.name.toUpperCase();
        Object.assign(name.style, { fontWeight: 'bold', flex: '1', overflow: 'hidden', textOverflow: 'ellipsis' });
        const client = document.createElement('span');
        client.textContent = d.client;
        Object.assign(client.style, { fontSize: '11px', opacity: '0.6', maxWidth: '110px', overflow: 'hidden', textOverflow: 'ellipsis' });
        const value = document.createElement('span');
        value.textContent = (d.delta === null ? '–' : `${d.delta < 0 ? '−' : '+'}${Math.abs(d.delta).toFixed(3)}`).padStart(7);
        Object.assign(value.style, {
            fontWeight: 'bold',
            color: d.delta === null ? (followed ? '#777' : NONE) : d.delta < 0 ? (followed ? '#15803d' : AHEAD) : (followed ? '#111' : BEHIND),
            textDecoration: d.wrPace && d.delta !== null ? 'underline' : 'none',
        });
        row.append(pos, stripe, name, client, value);
        if (this.onFollow) {
            row.style.cursor = 'pointer';
            row.title = `Follow ${d.name} · ${d.client}`;
            row.addEventListener('pointerdown', () => this.onFollow?.(d.carId));
        }
        return row;
    }
}

// The followed car's sectors: three columns, S1 / S2 / S3 (no label — the
// column order) — the box with its time in its colour (the lap before dimmed, WR underlined, the sector
// it is in outlined) over that sector's mini-sectors, stretched to the
// box's width (grey = not yet). WR (`wr`): a white bar under the box /
// block.
function sectorRows(view: SectorView): HTMLDivElement {
    const box = document.createElement('div');
    Object.assign(box.style, { display: 'flex', gap: '6px', margin: '3px 0 6px 24px', whiteSpace: 'normal' });
    let k = 0;
    view.mains.forEach((m, i) => {
        const column = document.createElement('div');
        Object.assign(column.style, { display: 'flex', flexDirection: 'column', gap: '3px', flex: '1' });
        const cell = document.createElement('span');
        cell.textContent = m ? m.time.toFixed(3) : '–';
        Object.assign(cell.style, {
            padding: '1px 4px',
            borderRadius: '3px',
            color: m ? '#111' : NONE,
            backgroundColor: m ? SECTOR_COLORS[m.colour] : 'transparent',
            opacity: m && !m.current ? '0.5' : '1',
            // WR: the same white bar under it as a WR mini-sector.
            boxShadow: m?.colour === 'wr' ? 'inset 0 -3px 0 #fff' : 'none',
            outline: view.sector === i + 1 ? '1px solid #fff' : 'none', // the sector it is in now
            whiteSpace: 'pre',
            textAlign: 'center',
        });
        cell.title = m ? `${m.colour === 'wr' ? 'faster than the WR' : m.colour}${m.current ? '' : ' (lap before)'}` : 'not yet';
        const strip = document.createElement('div');
        Object.assign(strip.style, { display: 'flex', gap: '1px' });
        for (let j = 0; j < view.miniCounts[i]; j++, k++) {
            const c = view.minis[k];
            const block = document.createElement('span');
            Object.assign(block.style, {
                flex: '1', height: '8px', borderRadius: '1px',
                backgroundColor: c ? SECTOR_COLORS[c] : SECTOR_NONE,
                boxShadow: c === 'wr' ? 'inset 0 -2px 0 #fff' : 'none',
            });
            strip.appendChild(block);
        }
        column.append(cell, strip);
        box.appendChild(column);
    });
    return box;
}

// The WR lap's S1 / S2 / S3 times, in neutral boxes.
function wrSectorRow(times: number[]): HTMLDivElement {
    const box = document.createElement('div');
    Object.assign(box.style, { display: 'flex', gap: '6px', margin: '3px 0 4px 24px', whiteSpace: 'normal' });
    times.forEach((t, i) => {
        const cell = document.createElement('span');
        cell.textContent = t.toFixed(3);
        Object.assign(cell.style, { flex: '1', textAlign: 'center', padding: '1px 4px', borderRadius: '3px', backgroundColor: '#3a3a3a', whiteSpace: 'pre' });
        box.appendChild(cell);
    });
    return box;
}

// The session best's S1 / S2 / S3 against the WR: each box its time in
// its colour (`wr` faster than the WR's sector — the white bar —, purple
// equal, yellow slower; grey without a WR; no gap shown), over that
// sector's mini-sectors coloured the same way.
function sessionSectorRows(sectors: RecordSectors): HTMLDivElement {
    const box = document.createElement('div');
    Object.assign(box.style, { display: 'flex', gap: '6px', margin: '3px 0 4px 24px', whiteSpace: 'normal' });
    let k = 0;
    sectors.mains.forEach((m, i) => {
        const column = document.createElement('div');
        Object.assign(column.style, { display: 'flex', flexDirection: 'column', gap: '3px', flex: '1' });
        const cell = document.createElement('span');
        cell.textContent = m.time.toFixed(3);
        Object.assign(cell.style, {
            textAlign: 'center', padding: '1px 4px', borderRadius: '3px', whiteSpace: 'pre',
            color: m.colour ? '#111' : 'white',
            backgroundColor: m.colour ? SECTOR_COLORS[m.colour] : '#3a3a3a',
            boxShadow: m.colour === 'wr' ? 'inset 0 -3px 0 #fff' : 'none',
        });
        cell.title = m.colour === 'wr' ? 'faster than the WR' : m.colour === 'purple' ? 'equal to the WR' : m.colour === 'yellow' ? 'slower than the WR' : 'no WR to compare';
        const strip = document.createElement('div');
        Object.assign(strip.style, { display: 'flex', gap: '1px' });
        for (let j = 0; j < sectors.miniCounts[i]; j++, k++) {
            const c = sectors.minis[k];
            const block = document.createElement('span');
            Object.assign(block.style, {
                flex: '1', height: '8px', borderRadius: '1px',
                backgroundColor: c ? SECTOR_COLORS[c] : SECTOR_NONE,
                boxShadow: c === 'wr' ? 'inset 0 -2px 0 #fff' : 'none',
            });
            strip.appendChild(block);
        }
        column.append(cell, strip);
        box.appendChild(column);
    });
    return box;
}

// A lap record, F1 style (WR and session alike): a white label, dark text
// (WR with a dark WR bar under it), the time, the CAR in caps + its
// client; "–" dimmed when there's none.
// `open`: its sectors shown (▾) / hidden (▸); null = none to show.
function recordRow(label: string, record: { name: string; client: string; lapTime: number } | null, wr: boolean, open: boolean | null): HTMLDivElement {
    const row = document.createElement('div');
    Object.assign(row.style, {
        display: 'flex', alignItems: 'center', gap: '6px',
        padding: '2px 6px 2px 2px', marginTop: '2px', borderRadius: '2px',
        backgroundColor: 'rgba(255, 255, 255, 0.06)',
        color: 'white',
        opacity: record ? '1' : '0.6',
    });
    const chip = document.createElement('span');
    chip.textContent = label;
    Object.assign(chip.style, {
        minWidth: '7ch', textAlign: 'center', fontWeight: 'bold', fontSize: '11px',
        padding: '1px 4px', borderRadius: '2px',
        color: record ? '#111' : 'white',
        backgroundColor: record ? '#f2f2f2' : SECTOR_NONE,
        boxShadow: wr && record ? 'inset 0 -3px 0 #111' : 'none',
    });
    const time = document.createElement('span');
    time.textContent = record ? formatLap(record.lapTime) : '–';
    time.style.fontWeight = 'bold';
    const marker = document.createElement('span');
    marker.textContent = open === null ? ' ' : open ? '▾' : '▸';
    marker.style.width = '1ch';
    row.append(marker, chip, time);
    if (record) {
        const name = document.createElement('span');
        name.textContent = record.name.toUpperCase();
        Object.assign(name.style, { fontWeight: 'bold', flex: '1', overflow: 'hidden', textOverflow: 'ellipsis' });
        const client = document.createElement('span');
        client.textContent = record.client;
        Object.assign(client.style, { fontSize: '11px', opacity: '0.6', maxWidth: '110px', overflow: 'hidden', textOverflow: 'ellipsis' });
        row.append(name, client);
    }
    return row;
}

// seconds → m:ss.mmm
function formatLap(time: number): string {
    const minutes = Math.floor(time / 60);
    return `${minutes}:${(time - minutes * 60).toFixed(3).padStart(6, '0')}`;
}

function readOpen(): boolean {
    try {
        return localStorage.getItem(OPEN_KEY) !== 'false';
    } catch {
        return true;
    }
}

function writeOpen(open: boolean): void {
    try {
        localStorage.setItem(OPEN_KEY, String(open));
    } catch {
        // no storage (private window): open / closed just isn't remembered
    }
}

function readFlag(key: string, fallback: boolean): boolean {
    try {
        const v = localStorage.getItem(key);
        return v === null ? fallback : v === 'true';
    } catch {
        return fallback;
    }
}

function writeFlag(key: string, value: boolean): void {
    try {
        localStorage.setItem(key, String(value));
    } catch {
        // no storage (private window): not remembered
    }
}
