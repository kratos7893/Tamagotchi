// Configuration limits and tuning
export const CFG = {
    MAX_STAT: 100,
    MIN_STAT: 0,
    TICK_MS: 1000,          // 1 real second = 1 tick
    DAY_TICKS: 60,          // 60 ticks (1 min) = 1 day for pacing 
    DECAY_INTERVAL: 60000,  // Decay interval ms (1 min, per prompt req: "cada minuto")
    COMPLAINT_MS: 30000,    // 30s beep
    EGG_HATCH_MS: 30000,    // 30s from shake to hatch
    DEATH_TIMER_MS: 120000, // 2 mins sick -> dead
    EVOLUTION_DAY: 10
};

// --- BASE STATE ---
export class TamagotchiState {
    constructor(game) {
        this.game = game;
        this.timers = []; 
    }
    
    getName() { return "base"; }
    
    onEnter() {}
    
    onExit() {
        this.timers.forEach(t => clearInterval(t));
        this.timers.forEach(t => clearTimeout(t));
        this.timers = [];
    }
    
    // Default behaviors (disabled by default)
    canFeed() { return false; }
    canClean() { return false; }
    canPlay() { return false; }
    canHeal() { return false; }
    canClickEgg() { return false; }
    
    // Core loop tick (usually 1/sec via game, but logic decays per minute)
    tick() {}
    
    // Utilities for subclasses
    addInterval(fn, ms) {
        const id = setInterval(fn.bind(this), ms);
        this.timers.push(id);
        return id;
    }
    addTimeout(fn, ms) {
        const id = setTimeout(fn.bind(this), ms);
        this.timers.push(id);
        return id;
    }
}

// --- EGG STATES ---
export class StateEggIdle extends TamagotchiState {
    getName() { return "egg"; }
    canClickEgg() { return true; }
    handleAction(type) {
        if (type === 'clickEgg') {
            this.game.transition(new StateEggShaking(this.game));
            return { accepted: true, emoji: '✨' };
        }
        return { accepted: false };
    }
}

export class StateEggShaking extends TamagotchiState {
    getName() { return "shaking"; }
    onEnter() {
        this.addTimeout(() => {
            this.game.transition(new StateAlive(this.game));
        }, CFG.EGG_HATCH_MS);
    }
    handleAction() { return { accepted: false }; }
}

// --- ALIVE STATES (Satisfied, Needed, Sick) ---
export class StateAlive extends TamagotchiState {
    getName() { return "alive"; }
    
    canFeed() { return true; }
    canClean() { return true; }
    canPlay() { return true; }
    canHeal() { return true; }

    onEnter() {
        // Only start age tick if we don't already have one in game layer
        // Actually, let's keep age & decay simple: Game calls tick() 1/sec on the active state
        this.lastDecay = Date.now();
    }

    tick() {
        // Daily progression checking
        if (this.game.stats.day >= CFG.EVOLUTION_DAY) {
            this.game.transition(new StateAdult(this.game));
            return;
        }

        this.checkDecay();
        this.checkTransitions();
    }

    checkDecay() {
        const now = Date.now();
        if (now - this.lastDecay >= CFG.DECAY_INTERVAL) {
            this.lastDecay = now;
            this.game.modifyStats({ hunger: 8, dirt: 6, happiness: -4 });
            
            // Health penalty for high hunger/dirt
            if (this.game.stats.hunger >= 90 || this.game.stats.dirt >= 90) {
                this.game.modifyStats({ health: -15 });
            }
        }
    }

    checkTransitions() {
        if (this.game.stats.health <= 0) {
            this.game.transition(new StateDead(this.game));
        } else if (this.game.stats.health < 20) {
            this.game.transition(new StateSick(this.game));
        } else if (this.game.stats.hunger > 70 || this.game.stats.dirt > 70) {
            this.game.transition(new StateNeeded(this.game));
        }
    }

    handleAction(type) {
        switch(type) {
            case 'feed':
                if (this.game.stats.hunger < 20) return { accepted: false, emoji: '😑' }; // Too full
                this.game.modifyStats({ hunger: -30, happiness: 5 });
                return { accepted: true, emoji: '😋' };
            case 'clean':
                if (this.game.stats.dirt === 0) return { accepted: false, emoji: '✨' };
                this.game.modifyStats({ dirt: -40, happiness: 5 });
                return { accepted: true, emoji: '🛁' };
            case 'play':
                this.game.modifyStats({ happiness: 25, hunger: 10, dirt: 5 });
                return { accepted: true, emoji: '🎉' };
            case 'medicine':
                return { accepted: false, emoji: '😅' }; // Not sick
        }
        return { accepted: false };
    }
}

export class StateNeeded extends StateAlive {
    getName() { return "needed"; }

    onEnter() {
        super.onEnter();
        // Beep every 30s
        this.addInterval(() => {
            if (this.game.onComplaint) this.game.onComplaint();
        }, CFG.COMPLAINT_MS);
    }

    checkTransitions() {
        if (this.game.stats.health <= 0) {
            this.game.transition(new StateDead(this.game));
        } else if (this.game.stats.health < 20) {
            this.game.transition(new StateSick(this.game));
        } else if (this.game.stats.hunger <= 70 && this.game.stats.dirt <= 70) {
            this.game.transition(new StateAlive(this.game)); // needs met
        }
    }
}

export class StateSick extends StateAlive {
    getName() { return "sick"; }
    
    canPlay() { return false; } // Disabled

    onEnter() {
        super.onEnter();
        // Death timer starts
        this.addTimeout(() => {
            this.game.stats.health = 0;
            this.game.transition(new StateDead(this.game));
        }, CFG.DEATH_TIMER_MS);
    }

    handleAction(type) {
        if (type === 'feed') return { accepted: false, emoji: '🤢' }; // Rejects food
        if (type === 'play') return { accepted: false, emoji: '🤒' };
        if (type === 'clean') {
            this.game.modifyStats({ dirt: -40 });
            return { accepted: true, emoji: '🛁' };
        }
        if (type === 'medicine') {
            this.game.modifyStats({ health: 50 });
            this.game.transition(new StateAlive(this.game));
            return { accepted: true, emoji: '💊' };
        }
        return { accepted: false };
    }
}

// --- ADULT STATES ---
export class StateAdult extends StateAlive {
    getName() { 
        return this.skin === 'A' ? "adult-a" : "adult-b";
    }

    onEnter() {
        super.onEnter();
        // Determine skin based on happiness at Day 10
        this.skin = this.game.stats.happiness >= 80 ? 'A' : 'B';
    }

    tick() {
        // Same as Alive, but no longer evolving
        this.checkDecay();
        this.checkTransitions();
    }
    
    checkTransitions() {
        if (this.game.stats.health <= 0) {
            this.game.transition(new StateDead(this.game));
        } else if (this.game.stats.health < 20) {
            // Can get sick as adult
            this.game.transition(new StateSick(this.game));
        } else if (this.game.stats.hunger > 70 || this.game.stats.dirt > 70) {
            this.game.transition(new StateNeeded(this.game));
        }
    }
}

// --- DEAD STATE ---
export class StateDead extends TamagotchiState {
    getName() { return "dead"; }
    onEnter() {
        this.game.saveScore();
    }
    handleAction() { return { accepted: false }; }
}

// --- MAIN FAÇADE CLASS ---
export class Tamagotchi {
    constructor() {
        this.stats = {
            hunger: 0,
            dirt: 0,
            happiness: 100,
            health: 100,
            day: 0,
            ticks: 0 // Used to track days
        };
        this.onChange = null;
        this.onComplaint = null;
        this.state = null;
        this.gameLoop = null;
    }

    init() {
        this.state = new StateEggIdle(this);
        this.state.onEnter();
        this.startGameLoop();
        this.notify();
    }

    startGameLoop() {
        if (this.gameLoop) clearInterval(this.gameLoop);
        this.gameLoop = setInterval(() => {
            // Time progression
            if (this.state.getName() !== 'egg' && this.state.getName() !== 'shaking' && this.state.getName() !== 'dead') {
                this.stats.ticks++;
                if (this.stats.ticks >= CFG.DAY_TICKS) {
                    this.stats.ticks = 0;
                    this.stats.day++;
                }
            }
            
            this.state.tick();
            this.notify();
        }, CFG.TICK_MS);
    }

    transition(newState) {
        if (this.state) this.state.onExit();
        this.state = newState;
        this.state.onEnter();
        this.notify();
    }

    action(type) {
        if (this.state.getName() === 'dead') return null;
        const res = this.state.handleAction(type);
        this.notify();
        return res;
    }

    modifyStats(changes) {
        for (let key in changes) {
            this.stats[key] = Math.max(CFG.MIN_STAT, Math.min(CFG.MAX_STAT, this.stats[key] + changes[key]));
        }
    }

    notify() {
        if (this.onChange) this.onChange(this.state.getName(), this.stats, this.state);
    }

    saveScore() {
        const score = (this.stats.day * 100) + (this.stats.happiness * 10);
        let scores = [];
        try {
            scores = JSON.parse(localStorage.getItem('tamagotchi_scores')) || [];
        } catch (e) { scores = []; }
        
        scores.push({
            date: new Date().toLocaleDateString(),
            days: this.stats.day,
            score: score
        });
        
        scores.sort((a, b) => b.score - a.score);
        localStorage.setItem('tamagotchi_scores', JSON.stringify(scores.slice(0, 5)));
        this.finalScore = score;
    }
}
