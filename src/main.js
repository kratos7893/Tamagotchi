import { Tamagotchi } from './tamagotchi.js';

class DOMHandler {
    constructor() {
        this.game = new Tamagotchi();
        
        // DOM Elements
        this.els = {
            device: document.getElementById('device'),
            screen: document.getElementById('screen'),
            character: document.getElementById('character'),
            statusLed: document.getElementById('status-led'),
            bubble: document.getElementById('reaction-bubble'),
            emoji: document.getElementById('reaction-emoji'),
            uiDay: document.getElementById('ui-day'),
            uiScore: document.getElementById('ui-score'),
            deathOverlay: document.getElementById('death-overlay'),
            finalDays: document.getElementById('final-days'),
            finalScore: document.getElementById('final-score'),
            highscores: document.getElementById('highscores'),
            
            bars: {
                hunger: document.getElementById('bar-hunger'),
                dirt: document.getElementById('bar-dirt'),
                happy: document.getElementById('bar-happy'),
                health: document.getElementById('bar-health'),
            },
            
            buttons: {
                feed: document.getElementById('btn-feed'),
                clean: document.getElementById('btn-clean'),
                play: document.getElementById('btn-play'),
                med: document.getElementById('btn-med'),
                lights: document.getElementById('btn-lights'),
                restart: document.getElementById('btn-restart')
            }
        };

        this.setupAudioContext();
        this.bindEvents();

        // Wire game
        this.game.onChange = this.updateUI.bind(this);
        this.game.onComplaint = this.playBeep.bind(this);
        this.game.init();

        // Used for dev tests
        window.__tama = this.game; 
    }

    setupAudioContext() {
        // Needs a user interaction first, so we initialize lazily or just try
        try {
            const AudioContext = window.AudioContext || window.webkitAudioContext;
            this.audioCtx = new AudioContext();
        } catch(e) { console.warn("Web Audio not supported"); }
    }

    playBeep() {
        if (!this.audioCtx) return;
        if (this.audioCtx.state === 'suspended') this.audioCtx.resume();
        const osc = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();
        osc.connect(gain);
        gain.connect(this.audioCtx.destination);
        
        osc.frequency.value = 440; // A4
        gain.gain.setValueAtTime(0.1, this.audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, this.audioCtx.currentTime + 0.5);
        
        osc.start();
        osc.stop(this.audioCtx.currentTime + 0.5);
    }

    bindEvents() {
        this.els.character.addEventListener('click', () => this.handleAction('clickEgg'));
        this.els.buttons.feed.addEventListener('click', () => this.handleAction('feed'));
        this.els.buttons.clean.addEventListener('click', () => this.handleAction('clean'));
        this.els.buttons.play.addEventListener('click', () => this.handleAction('play'));
        this.els.buttons.med.addEventListener('click', () => this.handleAction('medicine'));
        this.els.buttons.lights.addEventListener('click', () => this.toggleLights());
        this.els.buttons.restart.addEventListener('click', () => location.reload());
    }

    handleAction(type) {
        if (!this.game.state) return;
        
        // Awaken audio ctx on first click
        if (this.audioCtx && this.audioCtx.state === 'suspended') this.audioCtx.resume();
        
        const result = this.game.action(type);
        if (result) {
            if (result.emoji) this.showReaction(result.emoji);
            
            // Action animations
            if (result.accepted) {
                const animMap = {
                    'feed': 'anim-eat',
                    'clean': 'anim-clean',
                    'play': 'anim-play',
                    'medicine': 'anim-heal'
                };
                if (animMap[type]) {
                    this.els.character.classList.remove(animMap[type]);
                    void this.els.character.offsetWidth; // trigger reflow
                    this.els.character.classList.add(animMap[type]);
                    setTimeout(() => {
                        this.els.character.classList.remove(animMap[type]);
                    }, 1000);
                }
            }
        }
    }

    showReaction(emoji) {
        this.els.emoji.textContent = emoji;
        this.els.bubble.classList.remove('hidden');
        this.els.bubble.classList.add('show');
        
        if (this.bubbleTimer) clearTimeout(this.bubbleTimer);
        this.bubbleTimer = setTimeout(() => {
            this.els.bubble.classList.remove('show');
        }, 2000);
    }

    toggleLights() {
        this.els.device.classList.toggle('dark-mode');
    }

    updateBar(el, val, inverted = false) {
        el.style.width = `${val}%`;
        el.className = 'progress-fill'; // Reset
        
        // inverted logic (health, happy): 100=good, 0=bad
        // normal logic (hunger, dirt): 0=good, 100=bad
        
        if (inverted) {
            if (val > 60) el.classList.add('high');
            else if (val > 30) el.classList.add('med');
            else el.classList.add('low');
        } else {
            if (val < 40) el.classList.add('high');
            else if (val < 70) el.classList.add('med');
            else el.classList.add('low');
        }
    }

    updateUI(stateName, stats, stateObj) {
        // Stats
        this.els.uiDay.textContent = `Día ${stats.day}`;
        this.els.uiScore.textContent = `Score: ${(stats.day*100) + (stats.happiness*10)}`;
        
        this.updateBar(this.els.bars.hunger, stats.hunger);
        this.updateBar(this.els.bars.dirt, stats.dirt);
        this.updateBar(this.els.bars.happy, stats.happiness, true);
        this.updateBar(this.els.bars.health, stats.health, true);

        // Base state
        let classes = `character ${stateName}`;
        
        // Sub-states based on stats (only if alive and not hatching)
        if (stateName !== 'egg' && stateName !== 'shaking' && stateName !== 'dead') {
            if (stats.dirt > 50) classes += ' is-dirty';
            if (stats.hunger > 60) classes += ' is-hungry';
            if (stats.health < 40 && stateName !== 'sick') classes += ' is-sleepy'; // Sick has its own eyes
        }
        
        this.els.character.className = classes;
        
        // Button states
        this.els.buttons.feed.disabled = !stateObj.canFeed() && stateName !== 'alive' && stateName !== 'needed';
        this.els.buttons.clean.disabled = !stateObj.canClean() && stateName !== 'alive' && stateName !== 'needed' && stateName !== 'sick';
        this.els.buttons.play.disabled = !stateObj.canPlay() && stateName !== 'alive' && stateName !== 'needed';
        this.els.buttons.med.disabled = stateName !== 'sick';
        
        // LED state
        this.els.statusLed.className = 'led-indicator';
        this.els.device.classList.remove('sick-glow');
        if (stateName === 'needed') {
            this.els.statusLed.classList.add('warn');
        } else if (stateName === 'sick') {
            this.els.statusLed.classList.add('sick');
            this.els.device.classList.add('sick-glow');
        } else if (stateName === 'alive' || stateName.startsWith('adult')) {
            this.els.statusLed.classList.add('active');
        }
        
        // Death screen logic
        if (stateName === 'dead') {
            this.els.deathOverlay.classList.remove('hidden');
            this.els.finalDays.textContent = stats.day;
            this.els.finalScore.textContent = this.game.finalScore;
            this.renderHighscores();
        }
    }

    renderHighscores() {
        this.els.highscores.innerHTML = '';
        try {
            const scores = JSON.parse(localStorage.getItem('tamagotchi_scores')) || [];
            if (scores.length === 0) {
                this.els.highscores.innerHTML = '<li>Sin registros aún</li>';
            } else {
                scores.forEach(s => {
                    this.els.highscores.innerHTML += `<li><span>${s.date} (Día ${s.days})</span> <strong>${s.score}</strong></li>`;
                });
            }
        } catch (e) {}
    }
}

// Boot
window.addEventListener('DOMContentLoaded', () => {
    new DOMHandler();
});
