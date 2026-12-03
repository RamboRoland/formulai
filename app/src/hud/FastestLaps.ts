import type { LapTimeEntry } from '~/protocol';

// The lap records on the watched stage (evt:view/times), as the server chose
// them: the session best for the followed kart. Dumb widget like StatsBox:
// the view hands it the record, the kart and the followed car.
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

    public update(session: LapTimeEntry | null, kart: string | null, carId: string | null): void {
        const text = JSON.stringify([session, kart, carId]);
        if (text === this.shown) return;
        this.shown = text;
        const title = document.createElement('div');
        title.style.fontWeight = 'bold';
        title.style.marginBottom = '4px';
        title.textContent = `Lap records${kart ? ` · ${kart}` : ''}`;
        const row = document.createElement('div');
        if (session) {
            row.textContent = `Session  ${formatLap(session.lapTime)}  ${session.name}`;
            if (session.carId === carId) row.style.color = '#ffd54f';
        } else {
            row.style.color = '#999';
            row.textContent = 'No laps yet';
        }
        this.rootEl.replaceChildren(title, row);
    }

    public destroy(): void {
        this.rootEl.remove();
    }
}

// seconds → m:ss.mmm
function formatLap(time: number): string {
    const minutes = Math.floor(time / 60);
    return `${minutes}:${(time - minutes * 60).toFixed(3).padStart(6, '0')}`;
}
