import type { DataOf, LapDelta } from '~/protocol';

type Times = DataOf<'evt:view', 'times'>;

// Open / closed of the live delta list, remembered in this browser only.
const OPEN_KEY = 'formulai.liveDeltaOpen';
const AHEAD = '#66bb6a';
const BEHIND = 'white';
const NONE = '#999';
const FOLLOWED = '#ffd54f';

// The lap records on the watched stage, as the server chose them for the
// followed kart: the world record (none in a fast lobby), the session best
// (evt:view/times) and every car's live delta (the frame's `deltas`,
// worked out and sorted by the server). Dumb widget like StatsBox: the view
// hands it all; a click on a delta row asks the view to follow that car
// (`onFollow`, none → rows can't be clicked). Clicks act on
// pointerdown: the rows are drawn again up to 10× a second, so a full
// click (down + up) could end on a replaced row and be lost.
export class FastestLaps {
    private rootEl: HTMLDivElement;
    private shown = '';
    private open = readOpen();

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
    }

    public mount(parent: HTMLElement): void {
        parent.appendChild(this.rootEl);
    }

    public update(times: Pick<Times, 'session' | 'wr'> | null, kart: string | null, carId: string | null, deltas: LapDelta[]): void {
        const text = JSON.stringify([times, kart, carId, deltas, this.open]);
        if (text === this.shown) return;
        this.shown = text;
        const title = document.createElement('div');
        title.style.fontWeight = 'bold';
        title.style.marginBottom = '4px';
        title.textContent = `Lap records${kart ? ` · ${kart}` : ''}`;
        const rows = [title];
        if (times?.wr !== undefined) rows.push(line('WR', times.wr));
        const session = line('Session', times?.session ?? null);
        if (times?.session && times.session.carId === carId) session.style.color = FOLLOWED;
        rows.push(session);
        rows.push(this.deltaHeader());
        if (this.open) rows.push(...deltas.map(d => this.deltaRow(d, d.carId === carId)));
        this.rootEl.replaceChildren(...rows);
    }

    public destroy(): void {
        this.rootEl.remove();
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

    // "Fast 1 · Fast  −0.212": green ahead, white behind, grey "–" none;
    // on WR pace (projected lap beats the WR) underlined; the followed car ▶ + bold.
    // Click → follow that car.
    private deltaRow(d: LapDelta, followed: boolean): HTMLDivElement {
        const row = document.createElement('div');
        const value = d.delta === null ? '–' : `${d.delta < 0 ? '−' : '+'}${Math.abs(d.delta).toFixed(3)}`;
        row.textContent = `${followed ? '▶' : ' '} ${`${d.name} · ${d.client}`.padEnd(22)} ${value.padStart(7)}`;
        row.style.color = d.delta === null ? NONE : d.delta < 0 ? AHEAD : BEHIND;
        if (d.wrPace && d.delta !== null) row.style.textDecoration = 'underline';
        if (followed) row.style.fontWeight = 'bold';
        if (this.onFollow) {
            row.style.cursor = 'pointer';
            row.title = `Follow ${d.name} · ${d.client}`;
            row.addEventListener('pointerdown', () => this.onFollow?.(d.carId));
        }
        return row;
    }
}

// "WR       1:02.550  Fast 1 · Fast", or "–" when there's none.
function line(label: string, record: { name: string; client: string; lapTime: number } | null): HTMLDivElement {
    const row = document.createElement('div');
    row.textContent = `${label.padEnd(8)} ${record ? `${formatLap(record.lapTime)}  ${record.name} · ${record.client}` : '–'}`;
    if (!record) row.style.color = NONE;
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
