// Pulse Drift — Core 60fps Canvas Arcade Engine
// Supports Keyboard (WASD/Arrows + Space/E), Mouse Steering/Click, and Mobile Touch

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const distSq = (ax, ay, bx, by) => {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
};

export class PulseDriftEngine {
  constructor(canvas, audio, callbacks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.audio = audio;
    this.cb = callbacks;

    this.width = 960;
    this.height = 600;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.state = "title"; // title | playing | paused | gameover
    this.time = 0;
    this.hitstop = 0;
    this.shake = 0;
    this.gridPulse = 0;

    // Entities
    this.stars = [];
    this.player = null;
    this.enemies = [];
    this.bullets = [];
    this.shards = [];
    this.particles = [];
    this.popups = [];
    this.shockwaves = [];
    this.lasers = [];
    this.boss = null;

    // Run stats
    this.score = 0;
    this.wave = 1;
    this.waveTimer = 0;
    this.spawnTimer = 0;
    this.combo = 1;
    this.comboTimer = 0;
    this.maxCombo = 1;
    this.dashKills = 0;
    this.novaCharge = 0;

    // Input state
    this.keys = new Set();
    this.pointer = { active: false, x: 480, y: 300, isTouch: false };
    this.rafId = null;
    this.lastTs = 0;

    this.resize();
    this.initStars();
    this.resetEntities();
    this.bindInputs();
    this.loop = this.loop.bind(this);
    this.rafId = requestAnimationFrame(this.loop);
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    this.width = rect.width;
    this.height = rect.height;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  initStars() {
    this.stars = Array.from({ length: 75 }, () => ({
      x: Math.random() * this.width,
      y: Math.random() * this.height,
      r: 0.7 + Math.random() * 1.8,
      speed: 12 + Math.random() * 34,
      alpha: 0.25 + Math.random() * 0.55
    }));
  }

  resetEntities() {
    this.player = {
      x: this.width * 0.5,
      y: this.height * 0.55,
      vx: 0,
      vy: 0,
      angle: -Math.PI / 2,
      radius: 13,
      hp: 3,
      maxHp: 3,
      invuln: 0,
      dashTime: 0,
      dashCooldown: 0,
      dashMaxCooldown: 1.05,
      dashDirX: 0,
      dashDirY: -1,
      trail: []
    };

    this.enemies = [];
    this.bullets = [];
    this.shards = [];
    this.particles = [];
    this.popups = [];
    this.shockwaves = [];
    this.lasers = [];
    this.boss = null;

    this.score = 0;
    this.wave = 1;
    this.waveTimer = 0;
    this.spawnTimer = 0.6;
    this.combo = 1;
    this.comboTimer = 0;
    this.maxCombo = 1;
    this.dashKills = 0;
    this.novaCharge = 25;
    this.hitstop = 0;
    this.shake = 0;
  }

  start() {
    this.audio.unlock();
    this.resetEntities();
    this.state = "playing";
    this.audio.playWave();
    this.cb.onWaveBanner?.("WAVE 1 · INITIATE");
    this.emitHud();
  }

  pause() {
    if (this.state !== "playing") return;
    this.state = "paused";
    this.cb.onStateChange?.("paused");
  }

  resume() {
    if (this.state !== "paused") return;
    this.state = "playing";
    this.lastTs = performance.now();
    this.cb.onStateChange?.("playing");
  }

  bindInputs() {
    window.addEventListener("resize", () => {
      this.resize();
      if (this.player) {
        this.player.x = clamp(this.player.x, 24, this.width - 24);
        this.player.y = clamp(this.player.y, 24, this.height - 24);
      }
    });

    window.addEventListener("keydown", (e) => {
      const code = e.code;
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(code)) {
        if (this.state === "playing") e.preventDefault();
      }
      this.keys.add(code);

      if (code === "Space" || code === "ShiftLeft" || code === "ShiftRight") {
        if (this.state === "playing") this.triggerDash();
      } else if (code === "KeyE" || code === "KeyQ") {
        if (this.state === "playing") this.triggerNova();
      } else if (code === "KeyP" || code === "Escape") {
        if (this.state === "playing") this.pause();
        else if (this.state === "paused") this.resume();
      } else if (code === "KeyM") {
        this.cb.onToggleMute?.();
      }
    });

    window.addEventListener("keyup", (e) => {
      this.keys.delete(e.code);
    });

    const getCanvasPos = (clientX, clientY) => {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: clamp(clientX - rect.left, 0, this.width),
        y: clamp(clientY - rect.top, 0, this.height)
      };
    };

    this.canvas.addEventListener("mousemove", (e) => {
      if (this.state !== "playing") return;
      const pos = getCanvasPos(e.clientX, e.clientY);
      this.pointer.x = pos.x;
      this.pointer.y = pos.y;
      this.pointer.active = true;
      this.pointer.isTouch = false;
    });

    this.canvas.addEventListener("mousedown", (e) => {
      if (this.state !== "playing") return;
      this.audio.unlock();
      if (e.button === 0) this.triggerDash();
      else if (e.button === 2) this.triggerNova();
    });

    this.canvas.addEventListener("contextmenu", (e) => e.preventDefault());

    this.canvas.addEventListener(
      "touchstart",
      (e) => {
        if (this.state !== "playing") return;
        this.audio.unlock();
        const t = e.touches[0];
        if (!t) return;
        const pos = getCanvasPos(t.clientX, t.clientY);
        this.pointer.x = pos.x;
        this.pointer.y = pos.y;
        this.pointer.active = true;
        this.pointer.isTouch = true;
        this.cb.onTouchDetected?.();
      },
      { passive: true }
    );

    this.canvas.addEventListener(
      "touchmove",
      (e) => {
        if (this.state !== "playing") return;
        const t = e.touches[0];
        if (!t) return;
        const pos = getCanvasPos(t.clientX, t.clientY);
        this.pointer.x = pos.x;
        this.pointer.y = pos.y;
        this.pointer.active = true;
        this.pointer.isTouch = true;
      },
      { passive: true }
    );
  }

  triggerDash() {
    const p = this.player;
    if (!p || p.dashCooldown > 0 || p.dashTime > 0) return;

    let dx = 0;
    let dy = 0;
    if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) dy -= 1;
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) dy += 1;
    if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) dx -= 1;
    if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) dx += 1;

    if (dx === 0 && dy === 0) {
      if (this.pointer.active) {
        dx = this.pointer.x - p.x;
        dy = this.pointer.y - p.y;
      } else {
        dx = Math.cos(p.angle);
        dy = Math.sin(p.angle);
      }
    }

    const len = Math.hypot(dx, dy) || 1;
    p.dashDirX = dx / len;
    p.dashDirY = dy / len;
    p.angle = Math.atan2(p.dashDirY, p.dashDirX);
    p.dashTime = 0.19;
    p.dashCooldown = p.dashMaxCooldown;
    p.invuln = Math.max(p.invuln, 0.25);
    this.shake = Math.max(this.shake, 5);
    this.audio.playDash();
    this.spawnBurst(p.x, p.y, "#22d3ee", 14, 240);
  }

  triggerNova() {
    const p = this.player;
    if (!p || this.novaCharge < 100) return;

    this.novaCharge = 0;
    this.shake = 14;
    this.hitstop = 0.045;
    this.gridPulse = 1;
    this.audio.playNova();

    this.shockwaves.push({
      x: p.x,
      y: p.y,
      r: 20,
      maxR: Math.max(this.width, this.height) * 0.72,
      color: "#f43f5e",
      alpha: 1
    });

    // Convert all bullets into score shards
    for (const b of this.bullets) {
      this.shards.push({
        x: b.x,
        y: b.y,
        vx: (Math.random() - 0.5) * 90,
        vy: (Math.random() - 0.5) * 90,
        value: 35,
        life: 9,
        magnet: true
      });
    }
    this.bullets = [];

    // Damage / clear enemies
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      this.spawnBurst(e.x, e.y, e.color, 18, 260);
      this.addScore(180, e.x, e.y, "#f43f5e");
      this.enemies.splice(i, 1);
    }

    if (this.boss) {
      this.damageBoss(18, p.x, p.y);
    }
  }

  addScore(base, x, y, color = "#22d3ee") {
    const pts = Math.round(base * this.combo);
    this.score += pts;
    this.popups.push({
      x,
      y,
      text: `+${pts}`,
      color,
      life: 0.75,
      maxLife: 0.75
    });
  }

  bumpCombo(amount = 0.25) {
    this.combo = Math.min(8, +(this.combo + amount).toFixed(2));
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.comboTimer = 4.2;
  }

  spawnBurst(x, y, color, count = 12, speed = 180) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (0.25 + Math.random() * 0.85) * speed;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        r: 1.8 + Math.random() * 3.2,
        color,
        life: 0.32 + Math.random() * 0.35,
        maxLife: 0.67
      });
    }
  }

  spawnEdgePoint(margin = 28) {
    const side = Math.floor(Math.random() * 4);
    if (side === 0) return { x: Math.random() * this.width, y: -margin };
    if (side === 1) return { x: this.width + margin, y: Math.random() * this.height };
    if (side === 2) return { x: Math.random() * this.width, y: this.height + margin };
    return { x: -margin, y: Math.random() * this.height };
  }

  spawnEnemy() {
    const pos = this.spawnEdgePoint();
    const roll = Math.random();
    let type = "seeker";
    if (this.wave >= 3 && roll > 0.72) type = "turret";
    else if (this.wave >= 2 && roll > 0.48) type = "splitter";

    if (this.wave >= 4 && Math.random() < 0.18 && this.lasers.length < 2) {
      this.spawnLaser();
    }

    if (type === "seeker") {
      this.enemies.push({
        type,
        x: pos.x,
        y: pos.y,
        vx: 0,
        vy: 0,
        radius: 13,
        speed: 128 + this.wave * 11,
        hp: 1,
        color: "#f43f5e",
        angle: 0
      });
    } else if (type === "splitter") {
      this.enemies.push({
        type,
        x: pos.x,
        y: pos.y,
        vx: 0,
        vy: 0,
        radius: 17,
        speed: 92 + this.wave * 8,
        hp: 1,
        color: "#a855f7",
        angle: 0
      });
    } else {
      const tx = clamp(120 + Math.random() * (this.width - 240), 90, this.width - 90);
      const ty = clamp(100 + Math.random() * (this.height - 200), 90, this.height - 90);
      this.enemies.push({
        type: "turret",
        x: pos.x,
        y: pos.y,
        tx,
        ty,
        radius: 18,
        speed: 150,
        hp: 1,
        fireTimer: 1.1,
        color: "#f59e0b",
        angle: 0
      });
    }
  }

  spawnLaser() {
    const horizontal = Math.random() < 0.5;
    this.lasers.push({
      horizontal,
      pos: horizontal
        ? 90 + Math.random() * (this.height - 180)
        : 110 + Math.random() * (this.width - 220),
      warnTime: 1.05,
      activeTime: 0.42,
      timer: 0
    });
  }

  spawnBoss() {
    const hp = 48 + Math.floor(this.wave / 5) * 26;
    this.boss = {
      name: this.wave === 5 ? "PRISM WARDEN" : `OMEGA PRISM MK.${Math.floor(this.wave / 5)}`,
      x: this.width * 0.5,
      y: -60,
      targetY: this.height * 0.28,
      radius: 38,
      hp,
      maxHp: hp,
      angle: 0,
      fireTimer: 1.0,
      phaseTimer: 0,
      hitFlash: 0
    };
    this.cb.onWaveBanner?.(`BOSS · ${this.boss.name}`);
    this.audio.playWave();
  }

  damageBoss(dmg, hitX, hitY) {
    if (!this.boss) return;
    this.boss.hp -= dmg;
    this.boss.hitFlash = 0.14;
    this.spawnBurst(hitX, hitY, "#f59e0b", 16, 230);
    if (this.boss.hp <= 0) {
      const bx = this.boss.x;
      const by = this.boss.y;
      this.spawnBurst(bx, by, "#f43f5e", 46, 360);
      this.spawnBurst(bx, by, "#22d3ee", 32, 280);
      this.shockwaves.push({ x: bx, y: by, r: 24, maxR: 320, color: "#f59e0b", alpha: 1 });
      this.addScore(1500, bx, by, "#f59e0b");
      this.bumpCombo(1.0);
      this.shake = 16;
      this.audio.playNova();
      for (let i = 0; i < 12; i++) {
        this.shards.push({
          x: bx + (Math.random() - 0.5) * 60,
          y: by + (Math.random() - 0.5) * 60,
          vx: (Math.random() - 0.5) * 180,
          vy: (Math.random() - 0.5) * 180,
          value: 75,
          life: 10,
          magnet: true
        });
      }
      this.boss = null;
      this.advanceWave();
    }
  }

  advanceWave() {
    this.wave += 1;
    this.waveTimer = 0;
    this.gridPulse = 0.85;
    if (this.wave % 5 === 0) {
      this.spawnBoss();
    } else {
      const titles = [
        "VELOCITY SURGE",
        "PRISM SPLITTERS",
        "PULSE TURRETS",
        "LASER GRID",
        "OVERCLOCK",
        "HYPER DRIFT"
      ];
      const tag = titles[(this.wave - 1) % titles.length];
      this.cb.onWaveBanner?.(`WAVE ${this.wave} · ${tag}`);
      this.audio.playWave();
    }
  }

  hurtPlayer() {
    const p = this.player;
    if (p.invuln > 0) return;
    p.hp -= 1;
    p.invuln = 1.45;
    this.combo = 1;
    this.comboTimer = 0;
    this.shake = 13;
    this.hitstop = 0.055;
    this.audio.playHit();
    this.spawnBurst(p.x, p.y, "#f43f5e", 26, 280);

    // Push nearby bullets away for fairness
    this.bullets = this.bullets.filter((b) => distSq(b.x, b.y, p.x, p.y) > 130 * 130);

    if (p.hp <= 0) {
      this.state = "gameover";
      this.cb.onGameOver?.({
        score: this.score,
        wave: this.wave,
        maxCombo: this.maxCombo,
        dashKills: this.dashKills
      });
    }
  }

  update(dt) {
    this.time += dt;
    this.gridPulse = Math.max(0, this.gridPulse - dt * 1.4);
    this.shake = Math.max(0, this.shake - dt * 28);

    // Ambient starfield always moves
    for (const s of this.stars) {
      s.y += s.speed * dt * (this.state === "playing" ? 1.4 : 0.55);
      if (s.y > this.height + 4) {
        s.y = -4;
        s.x = Math.random() * this.width;
      }
    }

    if (this.state !== "playing") {
      return;
    }

    if (this.hitstop > 0) {
      this.hitstop -= dt;
      return;
    }

    this.audio.tickMusic(dt, Math.min(this.wave, 8));

    const p = this.player;
    p.invuln = Math.max(0, p.invuln - dt);
    p.dashCooldown = Math.max(0, p.dashCooldown - dt);

    // Combo decay
    if (this.combo > 1) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 1;
      }
    }

    // Player movement
    let moveX = 0;
    let moveY = 0;
    if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) moveY -= 1;
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) moveY += 1;
    if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) moveX -= 1;
    if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) moveX += 1;

    if (moveX !== 0 || moveY !== 0) {
      this.pointer.active = false;
    }

    if (p.dashTime > 0) {
      p.dashTime -= dt;
      const dashSpeed = 780;
      p.vx = p.dashDirX * dashSpeed;
      p.vy = p.dashDirY * dashSpeed;
      if (Math.random() < 0.75) {
        this.particles.push({
          x: p.x,
          y: p.y,
          vx: -p.vx * 0.1 + (Math.random() - 0.5) * 40,
          vy: -p.vy * 0.1 + (Math.random() - 0.5) * 40,
          r: 4,
          color: "#22d3ee",
          life: 0.22,
          maxLife: 0.22
        });
      }
    } else if (moveX !== 0 || moveY !== 0) {
      const len = Math.hypot(moveX, moveY) || 1;
      const speed = 340;
      p.vx += ((moveX / len) * speed - p.vx) * Math.min(1, dt * 16);
      p.vy += ((moveY / len) * speed - p.vy) * Math.min(1, dt * 16);
      p.angle = Math.atan2(p.vy, p.vx);
    } else if (this.pointer.active) {
      const dx = this.pointer.x - p.x;
      const dy = this.pointer.y - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 6) {
        const speed = Math.min(390, dist * 7.5);
        p.vx = (dx / dist) * speed;
        p.vy = (dy / dist) * speed;
        p.angle = Math.atan2(dy, dx);
      } else {
        p.vx *= 0.75;
        p.vy *= 0.75;
      }
    } else {
      p.vx *= Math.pow(0.001, dt);
      p.vy *= Math.pow(0.001, dt);
    }

    p.x = clamp(p.x + p.vx * dt, 18, this.width - 18);
    p.y = clamp(p.y + p.vy * dt, 18, this.height - 18);

    p.trail.push({ x: p.x, y: p.y });
    if (p.trail.length > 14) p.trail.shift();

    // Passive score + wave pacing
    this.score += Math.round(14 * dt * this.combo);
    if (!this.boss) {
      this.waveTimer += dt;
      const waveDuration = 16 + Math.min(this.wave * 1.5, 10);
      if (this.waveTimer >= waveDuration) {
        this.advanceWave();
      }
    }

    // Spawning enemies
    this.spawnTimer -= dt;
    const spawnInterval = this.boss
      ? 2.2
      : Math.max(0.42, 1.35 - this.wave * 0.095);
    if (this.spawnTimer <= 0 && this.enemies.length < 18) {
      this.spawnTimer = spawnInterval;
      this.spawnEnemy();
    }

    // Spawn periodic resonance shards so arena always rewards movement
    if (this.shards.length < 5 && Math.random() < dt * 0.85) {
      this.shards.push({
        x: 70 + Math.random() * (this.width - 140),
        y: 70 + Math.random() * (this.height - 140),
        vx: 0,
        vy: 0,
        value: 60,
        life: 12,
        magnet: false
      });
    }

    // Update enemies
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.type === "turret") {
        const dx = e.tx - e.x;
        const dy = e.ty - e.y;
        const d = Math.hypot(dx, dy);
        if (d > 8) {
          e.x += (dx / d) * e.speed * dt;
          e.y += (dy / d) * e.speed * dt;
        }
        e.angle += dt * 2.2;
        e.fireTimer -= dt;
        if (e.fireTimer <= 0) {
          e.fireTimer = Math.max(1.15, 2.05 - this.wave * 0.08);
          const count = 6 + Math.min(4, Math.floor(this.wave / 2));
          for (let k = 0; k < count; k++) {
            const a = e.angle + (k / count) * Math.PI * 2;
            this.bullets.push({
              x: e.x,
              y: e.y,
              vx: Math.cos(a) * (155 + this.wave * 8),
              vy: Math.sin(a) * (155 + this.wave * 8),
              r: 5.5,
              color: "#fbbf24"
            });
          }
        }
      } else {
        const dx = p.x - e.x;
        const dy = p.y - e.y;
        const d = Math.hypot(dx, dy) || 1;
        e.vx = (dx / d) * e.speed;
        e.vy = (dy / d) * e.speed;
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        e.angle = Math.atan2(dy, dx);
      }

      // Collision with player
      const hitDist = p.radius + e.radius + (p.dashTime > 0 ? 12 : -2);
      if (distSq(p.x, p.y, e.x, e.y) <= hitDist * hitDist) {
        if (p.dashTime > 0) {
          // Dash-slice kill!
          this.enemies.splice(i, 1);
          this.dashKills += 1;
          this.hitstop = 0.028;
          this.shake = Math.max(this.shake, 7);
          this.novaCharge = Math.min(100, this.novaCharge + 14);
          this.bumpCombo(0.35);
          this.addScore(150, e.x, e.y, "#22d3ee");
          this.audio.playKill(this.combo);
          this.spawnBurst(e.x, e.y, e.color, 20, 250);

          // Drop shards
          for (let s = 0; s < 2; s++) {
            this.shards.push({
              x: e.x,
              y: e.y,
              vx: (Math.random() - 0.5) * 140,
              vy: (Math.random() - 0.5) * 140,
              value: 45,
              life: 10,
              magnet: true
            });
          }

          // Splitter spawns 2 fast sparks if sliced? No, reward slicing by preventing split!
          // Only splits if non-dash or let's spawn harmless visual sparks
        } else {
          // Splitter bursts into bullets on collision
          if (e.type === "splitter") {
            for (let k = 0; k < 4; k++) {
              const a = (k / 4) * Math.PI * 2 + 0.4;
              this.bullets.push({
                x: e.x,
                y: e.y,
                vx: Math.cos(a) * 190,
                vy: Math.sin(a) * 190,
                r: 5,
                color: "#c084fc"
              });
            }
          }
          this.enemies.splice(i, 1);
          this.hurtPlayer();
        }
      }
    }

    // Update Boss
    if (this.boss) {
      const b = this.boss;
      b.phaseTimer += dt;
      b.angle += dt * 1.4;
      b.hitFlash = Math.max(0, b.hitFlash - dt);

      if (b.y < b.targetY) {
        b.y += 120 * dt;
      } else {
        b.x = this.width * 0.5 + Math.sin(b.phaseTimer * 0.9) * (this.width * 0.28);
        b.y = b.targetY + Math.cos(b.phaseTimer * 1.5) * 34;
      }

      b.fireTimer -= dt;
      if (b.fireTimer <= 0) {
        b.fireTimer = 0.88;
        const count = 10;
        for (let k = 0; k < count; k++) {
          const a = b.angle + (k / count) * Math.PI * 2;
          this.bullets.push({
            x: b.x,
            y: b.y,
            vx: Math.cos(a) * 205,
            vy: Math.sin(a) * 205,
            r: 6,
            color: k % 2 === 0 ? "#f43f5e" : "#f59e0b"
          });
        }
      }

      const d2 = distSq(p.x, p.y, b.x, b.y);
      const rSum = p.radius + b.radius + (p.dashTime > 0 ? 10 : -2);
      if (d2 <= rSum * rSum) {
        if (p.dashTime > 0) {
          p.dashTime = 0;
          // Bounce player back safely
          const ang = Math.atan2(p.y - b.y, p.x - b.x);
          p.vx = Math.cos(ang) * 360;
          p.vy = Math.sin(ang) * 360;
          p.invuln = 0.4;
          this.hitstop = 0.035;
          this.shake = 10;
          this.novaCharge = Math.min(100, this.novaCharge + 16);
          this.audio.playKill(this.combo + 2);
          this.damageBoss(12, p.x, p.y);
        } else {
          this.hurtPlayer();
        }
      }
    }

    // Update bullets
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.x < -30 || b.x > this.width + 30 || b.y < -30 || b.y > this.height + 30) {
        this.bullets.splice(i, 1);
        continue;
      }
      const r = p.radius + b.r - 3;
      if (distSq(p.x, p.y, b.x, b.y) <= r * r) {
        if (p.dashTime > 0) {
          // Grazing/dashing through bullets converts them to bonus Nova charge!
          this.bullets.splice(i, 1);
          this.novaCharge = Math.min(100, this.novaCharge + 4);
          this.addScore(40, b.x, b.y, "#38bdf8");
          this.spawnBurst(b.x, b.y, "#22d3ee", 5, 120);
        } else {
          this.bullets.splice(i, 1);
          this.hurtPlayer();
        }
      }
    }

    // Update lasers
    for (let i = this.lasers.length - 1; i >= 0; i--) {
      const l = this.lasers[i];
      l.timer += dt;
      if (l.timer >= l.warnTime && l.timer <= l.warnTime + l.activeTime) {
        const hit = l.horizontal
          ? Math.abs(p.y - l.pos) < p.radius + 10
          : Math.abs(p.x - l.pos) < p.radius + 10;
        if (hit && p.dashTime <= 0) {
          this.hurtPlayer();
        }
      }
      if (l.timer > l.warnTime + l.activeTime) {
        this.lasers.splice(i, 1);
      }
    }

    // Update shards
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const s = this.shards[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.shards.splice(i, 1);
        continue;
      }
      const dx = p.x - s.x;
      const dy = p.y - s.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < 150 || s.magnet) {
        const pull = s.magnet ? 480 : 320;
        s.vx += ((dx / d) * pull - s.vx) * Math.min(1, dt * 8);
        s.vy += ((dy / d) * pull - s.vy) * Math.min(1, dt * 8);
      } else {
        s.vx *= 0.94;
        s.vy *= 0.94;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;

      if (d < p.radius + 14) {
        this.shards.splice(i, 1);
        this.bumpCombo(0.2);
        this.novaCharge = Math.min(100, this.novaCharge + 9);
        this.addScore(s.value, s.x, s.y, "#34d399");
        this.audio.playShard(this.combo);
        this.spawnBurst(s.x, s.y, "#34d399", 6, 120);
      }
    }

    // Update particles, popups, shockwaves
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 0.95;
      pt.vy *= 0.95;
      if (pt.life <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.life -= dt;
      pop.y -= 36 * dt;
      if (pop.life <= 0) this.popups.splice(i, 1);
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.r += 780 * dt;
      sw.alpha = Math.max(0, 1 - sw.r / sw.maxR);
      if (sw.r >= sw.maxR) this.shockwaves.splice(i, 1);
    }

    this.emitHud();
  }

  emitHud() {
    const p = this.player;
    this.cb.onHudUpdate?.({
      score: this.score,
      combo: this.combo,
      wave: this.wave,
      hp: p.hp,
      maxHp: p.maxHp,
      nova: this.novaCharge,
      dashPct: clamp(1 - p.dashCooldown / p.dashMaxCooldown, 0, 1),
      boss: this.boss ? { name: this.boss.name, hp: this.boss.hp, maxHp: this.boss.maxHp } : null
    });
  }

  render() {
    const ctx = this.ctx;
    ctx.save();

    // Background fill
    ctx.fillStyle = "#050814";
    ctx.fillRect(0, 0, this.width, this.height);

    // Camera shake
    if (this.shake > 0.2) {
      ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
    }

    // Reactive neon grid
    const gridSize = 48;
    const offsetY = (this.time * 22) % gridSize;
    ctx.strokeStyle = `rgba(34, 211, 238, ${0.055 + this.gridPulse * 0.14})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= this.width; x += gridSize) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, this.height);
    }
    for (let y = offsetY; y <= this.height; y += gridSize) {
      ctx.moveTo(0, y);
      ctx.lineTo(this.width, y);
    }
    ctx.stroke();

    // Stars
    for (const s of this.stars) {
      ctx.fillStyle = `rgba(226, 232, 240, ${s.alpha})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Shockwaves
    for (const sw of this.shockwaves) {
      ctx.save();
      ctx.strokeStyle = sw.color;
      ctx.globalAlpha = sw.alpha;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Lasers
    for (const l of this.lasers) {
      const active = l.timer >= l.warnTime;
      ctx.save();
      if (!active) {
        const blink = 0.25 + 0.35 * Math.sin(this.time * 28);
        ctx.strokeStyle = `rgba(244, 63, 94, ${blink})`;
        ctx.setLineDash([8, 8]);
        ctx.lineWidth = 2;
      } else {
        ctx.strokeStyle = "#f43f5e";
        ctx.shadowColor = "#f43f5e";
        ctx.shadowBlur = 18;
        ctx.lineWidth = 14;
      }
      ctx.beginPath();
      if (l.horizontal) {
        ctx.moveTo(0, l.pos);
        ctx.lineTo(this.width, l.pos);
      } else {
        ctx.moveTo(l.pos, 0);
        ctx.lineTo(l.pos, this.height);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Shards
    for (const s of this.shards) {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(this.time * 3.5);
      ctx.fillStyle = "#34d399";
      ctx.shadowColor = "#34d399";
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.lineTo(6, 0);
      ctx.lineTo(0, 8);
      ctx.lineTo(-6, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Bullets
    for (const b of this.bullets) {
      ctx.save();
      ctx.fillStyle = b.color;
      ctx.shadowColor = b.color;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Enemies
    for (const e of this.enemies) {
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.rotate(e.angle);
      ctx.strokeStyle = e.color;
      ctx.fillStyle = `${e.color}33`;
      ctx.shadowColor = e.color;
      ctx.shadowBlur = 14;
      ctx.lineWidth = 2.4;

      ctx.beginPath();
      if (e.type === "seeker") {
        ctx.moveTo(e.radius, 0);
        ctx.lineTo(-e.radius * 0.85, -e.radius * 0.75);
        ctx.lineTo(-e.radius * 0.4, 0);
        ctx.lineTo(-e.radius * 0.85, e.radius * 0.75);
        ctx.closePath();
      } else if (e.type === "splitter") {
        ctx.moveTo(0, -e.radius);
        ctx.lineTo(e.radius, 0);
        ctx.lineTo(0, e.radius);
        ctx.lineTo(-e.radius, 0);
        ctx.closePath();
      } else {
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2;
          const px = Math.cos(a) * e.radius;
          const py = Math.sin(a) * e.radius;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
      }
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Boss
    if (this.boss) {
      const b = this.boss;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.angle);
      const col = b.hitFlash > 0 ? "#ffffff" : "#f43f5e";
      ctx.strokeStyle = col;
      ctx.fillStyle = b.hitFlash > 0 ? "rgba(255,255,255,0.45)" : "rgba(244,63,94,0.22)";
      ctx.shadowColor = col;
      ctx.shadowBlur = 24;
      ctx.lineWidth = 3;

      ctx.beginPath();
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const rad = k % 2 === 0 ? b.radius : b.radius * 0.68;
        const px = Math.cos(a) * rad;
        const py = Math.sin(a) * rad;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Core orb
      ctx.fillStyle = "#fbbf24";
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Player & Trail
    const p = this.player;
    if (p) {
      if (p.trail.length > 1) {
        ctx.save();
        for (let i = 1; i < p.trail.length; i++) {
          const t0 = p.trail[i - 1];
          const t1 = p.trail[i];
          const alpha = (i / p.trail.length) * (p.dashTime > 0 ? 0.75 : 0.35);
          ctx.strokeStyle = `rgba(34, 211, 238, ${alpha})`;
          ctx.lineWidth = (i / p.trail.length) * (p.dashTime > 0 ? 11 : 6);
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(t0.x, t0.y);
          ctx.lineTo(t1.x, t1.y);
          ctx.stroke();
        }
        ctx.restore();
      }

      const blinkHide = p.invuln > 0 && p.dashTime <= 0 && Math.floor(this.time * 20) % 2 === 0;
      if (!blinkHide) {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.shadowColor = p.dashTime > 0 ? "#ffffff" : "#22d3ee";
        ctx.shadowBlur = p.dashTime > 0 ? 26 : 16;
        ctx.fillStyle = p.dashTime > 0 ? "#ffffff" : "#22d3ee";
        ctx.strokeStyle = "#e0f2fe";
        ctx.lineWidth = 2;

        ctx.beginPath();
        ctx.moveTo(16, 0);
        ctx.lineTo(-12, -10);
        ctx.lineTo(-6, 0);
        ctx.lineTo(-12, 10);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Nova ready ring
        if (this.novaCharge >= 100) {
          ctx.strokeStyle = `rgba(244, 63, 94, ${0.5 + 0.4 * Math.sin(this.time * 10)})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, 22, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // Particles
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const pt of this.particles) {
      ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Score Popups
    ctx.save();
    ctx.font = "800 13px -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.textAlign = "center";
    for (const pop of this.popups) {
      ctx.globalAlpha = clamp(pop.life / pop.maxLife, 0, 1);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
    }
    ctx.restore();

    ctx.restore();
  }

  loop(ts) {
    if (!this.lastTs) this.lastTs = ts;
    const dt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000));
    this.lastTs = ts;

    this.update(dt);
    this.render();
    this.rafId = requestAnimationFrame(this.loop);
  }
}
