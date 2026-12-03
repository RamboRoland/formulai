import type { DataOf } from '~/protocol';

type Times = DataOf<'evt:view', 'times'>;

// The lap records on the watched stage (evt:view/times), as the server chose
// them for the followed kart: the world record (none in a fast lobby) and
// the session best. Dumb widget like StatsBox: the view hands it the
// records, the kart and the followed car.
export class FastestLaps {
    private rootEl: HTMLDivElement;
    private shown = '';

    public constructor() {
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
        });
    }

    public mount(parent: HTMLElement): void {
        parent.appendChild(this.rootEl);
    }

    public update(times: Pick<Times, 'session' | 'wr'> | null, kart: string | null, carId: string | null): void {
        const text = JSON.stringify([times, kart, carId]);
        if (text === this.shown) return;
        this.shown = text;
        const title = document.createElement('div');
        title.style.fontWeight = 'bold';
        title.style.marginBottom = '4px';
        title.textContent = `Lap records${kart ? ` · ${kart}` : ''}`;
        const rows = [title];
        if (times?.wr !== undefined) rows.push(line('WR', times.wr));
        const session = line('Session', times?.session ?? null);
        if (times?.session && times.session.carId === carId) session.style.color = '#ffd54f';
        rows.push(session);
        this.rootEl.replaceChildren(...rows);
    }

    public destroy(): void {
        this.rootEl.remove();
    }
}

// "WR       1:02.550  Fast 1 · Fast", or "–" when there's none.
function line(label: string, record: { name: string; client: string; lapTime: number } | null): HTMLDivElement {
    const row = document.createElement('div');
    row.textContent = `${label.padEnd(8)} ${record ? `${formatLap(record.lapTime)}  ${record.name} · ${record.client}` : '–'}`;
    if (!record) row.style.color = '#999';
    return row;
}

// seconds → m:ss.mmm
function formatLap(time: number): string {
    const minutes = Math.floor(time / 60);
    return `${minutes}:${(time - minutes * 60).toFixed(3).padStart(6, '0')}`;
}
