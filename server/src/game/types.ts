import type { Session } from "./sessions/Session";

export type GameMode = 'player' | 'ai';

export interface RacingGameState {
    lapTime: number;
    lastLapTime: number;
    //totalSectorLines: number;
    //completedLaps: number;
    //passedSectorLines: boolean[];
    //currentSectorLine: number;
}

export interface ControlsState {
    // Pedals 0 (off) .. 1 (fully pressed).
    forward: number;
    backward: number;
    // -1 (full left) .. 1 (full right) × the car's steeringLock.
    steering: number;
    brake: number;
    restart: boolean;
}

export interface GameState {
    car: {
        name: string;
        speed: number;
        maxSpeed: number;
        x: number;
        y: number;
        angle: number;
        hasCollision: boolean;
        rays: number[];
    };
    track: {
        name: string;
        layout: string;
        loop: boolean;
        totalSectorLines: number;
        currentSectorLine: number;
        laps: number;
        completedLaps: number;
        lapTime: number;
        lastLapTime: number;
    };
    stage: {
        completed: boolean;
    };
    session: {
        completed: boolean;
    };
}

export interface RacingGameProps {
    gameMode: GameMode;
    gameSession: Session;
}

export interface StatsBoxProps {
    speed: number;
    angle: number;
    x: number;
    y: number;
    hasCollision: boolean;
    lapTime: number;
    currentSectorLine: number;
    totalSectorLines: number;
    completedLaps: number;
}