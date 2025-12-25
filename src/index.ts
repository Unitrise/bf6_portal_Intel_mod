/**
 * Special Ops Intel Hunt (SP / Co-op ready)
 *
 * Godot setup assumptions:
 * - InteractPoints ObjId: 4001..4030 (intel_01..intel_30)
 * - Each InteractPoint has metadata/intel_id (optional but recommended)
 * - WorldIcons in scene are optional; this script uses ONE slot icon and moves it to the active intel position.
 *
 * IMPORTANT (hosted stability):
 * - Do NOT spawn the 60 enemy AI via script initially. Configure bots/AI counts in the Experience settings.
 *   (Script spawning often differs between local and hosted.)
 */

export const bf6Strings = {
  missionStarted: "Mission started! Secure all intel.",
  warmup: "Insertion... ({0}s)",
  newObjective: "New Objective: Secure intel ({0}s)",
  intelSecured: "Intel secured: {0}/{1}",
  timeExpired: "Time expired! Next intel...",
  missionWin: "MISSION COMPLETE",
  missionLose: "MISSION FAILED (Squad wiped twice)",
  objectiveLabel: "INTEL",
  scoreLabel: "Intel: {0}/{1}",
  timeLabel: "Time: {0}s",
  title: "SPECIAL OPS",
  wipesLabel: "Wipes: {0}/{1}",
};

type Phase = "Idle" | "Warmup" | "Objective" | "Win" | "Lose";

// --- Tuning
const WARMUP_SEC = 15;
const OBJECTIVE_TIME_SEC = 500; // per-intel timer
const WIN_TARGET = 30;          // you said 30 total
const MAX_WIPES = 2;

// Intel ObjId range (match your Godot ObjIds)
const INTEL_OBJID_START = 4001;
const INTEL_OBJID_END = 4030;

// Use ONE icon slot and move it to the active intel
const OBJECTIVE_WORLD_ICON_SLOT = 1;

// UI names
const UI_ROOT_CONTAINER = "OpsHud";
const UI_TITLE = "OpsTitle";
const UI_SCORE = "OpsScore";
const UI_TIME = "OpsTime";
const UI_WIPES = "OpsWipes";

// --- Runtime state
let phase: Phase = "Idle";
let started = false;

let primaryPlayer: mod.Player | null = null;
let playerTeam: mod.Team | null = null;

let warmupEndsAt = 0;
let objectiveEndsAt = 0;

let intelCollected = 0;
let wipes = 0;

let activeIntelObjId: number | null = null;
let lastIntelObjId: number | null = null;

let uiCreated = false;
let wipeLatch = false; // prevents counting multiple wipes while team is dead

// ---------- Helpers

function nowSeconds(): number {
  return mod.GetMatchTimeElapsed();
}

function msg(text: string, a?: any, b?: any, c?: any): mod.Message {
  // mod.Message supports format tokens {0} {1} etc
  // (keep args optional)
  if (a === undefined) return mod.Message(text);
  if (b === undefined) return mod.Message(text, a);
  if (c === undefined) return mod.Message(text, a, b);
  return mod.Message(text, a, b, c);
}

function notify(player: mod.Player, message: mod.Message): void {
  mod.DisplayNotificationMessage(message, player);
}

function notifyAll(message: mod.Message): void {
  const arr = mod.AllPlayers();
  const n = mod.CountOf(arr);
  for (let i = 0; i < n; i++) {
    notify(mod.ValueInArray(arr, i) as mod.Player, message);
  }
}

function getIntelInteractPoint(objId: number): mod.InteractPoint | null {
  try {
    return mod.GetInteractPoint(objId);
  } catch {
    return null;
  }
}

function setIntelEnabled(objId: number, enabled: boolean): void {
  const ip = getIntelInteractPoint(objId);
  if (!ip) return;
  mod.EnableInteractPoint(ip, enabled);
}

function disableAllIntel(): void {
  for (let id = INTEL_OBJID_START; id <= INTEL_OBJID_END; id++) {
    setIntelEnabled(id, false);
  }
}

// Choose a random existing intel, avoiding immediate repeat
function chooseRandomIntelObjId(): number | null {
  const available: number[] = [];
  for (let id = INTEL_OBJID_START; id <= INTEL_OBJID_END; id++) {
    const ip = getIntelInteractPoint(id);
    if (!ip) continue;
    if (lastIntelObjId !== null && id === lastIntelObjId) continue;
    available.push(id);
  }

  if (available.length === 0) return null;

  const chosen = available[Math.floor(Math.random() * available.length)];
  lastIntelObjId = chosen;
  return chosen;
}

// ---------- World Icon (single slot, moved to intel position)

function getObjectiveIcon(): mod.WorldIcon {
  return mod.GetWorldIcon(OBJECTIVE_WORLD_ICON_SLOT);
}

function hideObjectiveIcon(): void {
  const icon = getObjectiveIcon();
  mod.EnableWorldIconImage(icon, false);
  mod.EnableWorldIconText(icon, false);
}

function showObjectiveIconAtInteractPoint(intelObjId: number): void {
  const ip = getIntelInteractPoint(intelObjId);
  if (!ip) return;

  // Use the interact point position as source of truth
  const pos = mod.GetObjectPosition(ip); // position getter for world objects

  // Extract vector components using SDK functions
  const posX = mod.XComponentOf(pos);
  const posY = mod.YComponentOf(pos);
  const posZ = mod.ZComponentOf(pos);

  const icon = getObjectiveIcon();
  mod.SetWorldIconPosition(icon, mod.CreateVector(posX, posY + 2.0, posZ));
  mod.SetWorldIconColor(icon, mod.CreateVector(1.0, 0.85, 0.0));
  mod.SetWorldIconText(icon, msg(bf6Strings.objectiveLabel));
  mod.SetWorldIconImage(icon, mod.WorldIconImages.Flag);

  // Optional: restrict to player team (if API supports it)
  if (playerTeam) mod.SetWorldIconOwner(icon, playerTeam);

  mod.EnableWorldIconText(icon, true);
  mod.EnableWorldIconImage(icon, true);
}

// ---------- UI

function createUIOnce(forPlayer: mod.Player): void {
  if (uiCreated) return;

  const root = mod.GetUIRoot();
  const team = mod.GetTeam(forPlayer);

  mod.AddUIContainer(
    UI_ROOT_CONTAINER,
    mod.CreateVector(0, 50, 0),
    mod.CreateVector(320, 120, 0),
    mod.UIAnchor.TopCenter,
    root,
    true,
    10,
    mod.CreateVector(0, 0, 0),
    0.55,
    mod.UIBgFill.Solid,
    mod.UIDepth.AboveGameUI,
    team
  );

  const container = mod.FindUIWidgetWithName(UI_ROOT_CONTAINER);

  const gold = mod.CreateVector(1.0, 0.85, 0.0);
  const white = mod.CreateVector(1.0, 1.0, 1.0);
  const transparent = mod.CreateVector(0, 0, 0);

  mod.AddUIText(
    UI_TITLE,
    mod.CreateVector(0, 5, 0),
    mod.CreateVector(300, 25, 0),
    mod.UIAnchor.TopCenter,
    container,
    true,
    0,
    transparent,
    0,
    mod.UIBgFill.None,
    msg(bf6Strings.title),
    24,
    gold,
    1.0,
    mod.UIAnchor.TopCenter
  );

  mod.AddUIText(
    UI_SCORE,
    mod.CreateVector(0, 35, 0),
    mod.CreateVector(300, 22, 0),
    mod.UIAnchor.TopCenter,
    container,
    true,
    0,
    transparent,
    0,
    mod.UIBgFill.None,
    msg(bf6Strings.scoreLabel, 0, WIN_TARGET),
    18,
    white,
    1.0,
    mod.UIAnchor.TopCenter
  );

  mod.AddUIText(
    UI_TIME,
    mod.CreateVector(0, 58, 0),
    mod.CreateVector(300, 22, 0),
    mod.UIAnchor.TopCenter,
    container,
    true,
    0,
    transparent,
    0,
    mod.UIBgFill.None,
    msg(bf6Strings.timeLabel, 0),
    18,
    white,
    0.9,
    mod.UIAnchor.TopCenter
  );

  mod.AddUIText(
    UI_WIPES,
    mod.CreateVector(0, 81, 0),
    mod.CreateVector(300, 22, 0),
    mod.UIAnchor.TopCenter,
    container,
    true,
    0,
    transparent,
    0,
    mod.UIBgFill.None,
    msg(bf6Strings.wipesLabel, 0, MAX_WIPES),
    18,
    white,
    0.9,
    mod.UIAnchor.TopCenter
  );

  uiCreated = true;
}

function setText(name: string, message: mod.Message): void {
  const w = mod.FindUIWidgetWithName(name);
  if (w) mod.SetUITextLabel(w, message);
}

function updateUI(): void {
  if (!uiCreated) return;

  setText(UI_SCORE, msg(bf6Strings.scoreLabel, intelCollected, WIN_TARGET));
  setText(UI_WIPES, msg(bf6Strings.wipesLabel, wipes, MAX_WIPES));

  const t = nowSeconds();

  if (phase === "Warmup") {
    const rem = Math.max(0, Math.floor(warmupEndsAt - t));
    setText(UI_TIME, msg(bf6Strings.timeLabel, rem));
  } else if (phase === "Objective") {
    const rem = Math.max(0, Math.floor(objectiveEndsAt - t));
    setText(UI_TIME, msg(bf6Strings.timeLabel, rem));

    // Optional: red when low
    const timeW = mod.FindUIWidgetWithName(UI_TIME);
    if (timeW) {
      if (rem <= 60) mod.SetUITextColor(timeW, mod.CreateVector(1.0, 0.3, 0.3));
      else mod.SetUITextColor(timeW, mod.CreateVector(1.0, 1.0, 1.0));
    }
  } else {
    setText(UI_TIME, msg(bf6Strings.timeLabel, 0));
  }
}

// ---------- Mission flow

function resetRoundState(): void {
  phase = "Idle";
  started = false;

  primaryPlayer = null;
  playerTeam = null;

  warmupEndsAt = 0;
  objectiveEndsAt = 0;

  intelCollected = 0;
  wipes = 0;

  activeIntelObjId = null;
  lastIntelObjId = null;

  uiCreated = false;
  wipeLatch = false;

  hideObjectiveIcon();
  disableAllIntel();
}

function startWarmup(p: mod.Player): void {
  phase = "Warmup";
  warmupEndsAt = nowSeconds() + WARMUP_SEC;

  notify(p, msg(bf6Strings.missionStarted));
  notify(p, msg(bf6Strings.warmup, WARMUP_SEC));
}

function startNextObjective(): void {
  if (!primaryPlayer || phase === "Win" || phase === "Lose") return;

  // Pick a random intel among existing InteractPoints
  const nextObjId = chooseRandomIntelObjId();
  if (nextObjId === null) {
    // No intel points found -> fail safe
    notify(primaryPlayer, msg("No intel interact points found (4001..4030)."));
    return;
  }

  phase = "Objective";
  activeIntelObjId = nextObjId;

  disableAllIntel();
  setIntelEnabled(nextObjId, true);

  objectiveEndsAt = nowSeconds() + OBJECTIVE_TIME_SEC;

  showObjectiveIconAtInteractPoint(nextObjId);
  notify(primaryPlayer, msg(bf6Strings.newObjective, OBJECTIVE_TIME_SEC));
}

function onIntelCollected(collector: mod.Player, objId: number): void {
  intelCollected += 1;

  // Turn off this one (we reuse pool randomly later)
  setIntelEnabled(objId, false);
  hideObjectiveIcon();
  activeIntelObjId = null;

  notify(collector, msg(bf6Strings.intelSecured, intelCollected, WIN_TARGET));

  if (intelCollected >= WIN_TARGET) {
    phase = "Win";
    hideObjectiveIcon();
    disableAllIntel();
    notifyAll(msg(bf6Strings.missionWin));

    // Winner is collector team
    mod.EndGameMode(mod.GetTeam(collector));
    return;
  }

  startNextObjective();
}

function failObjectiveAndAdvance(): void {
  if (!primaryPlayer) return;
  hideObjectiveIcon();
  activeIntelObjId = null;
  notify(primaryPlayer, msg(bf6Strings.timeExpired));
  startNextObjective();
}

// ---------- Wipe detection (simple + hosted-safe)
//
// We treat "wipe" as: no alive soldiers on player team.
// This is conservative; you can refine later with dedicated death events if available.

function countAliveOnTeam(team: mod.Team): number {
  const arr = mod.AllPlayers();
  const n = mod.CountOf(arr);
  let alive = 0;

  for (let i = 0; i < n; i++) {
    const pl = mod.ValueInArray(arr, i) as mod.Player;
    if (mod.GetTeam(pl) !== team) continue;

    // IsAlive is not always present in every build; IsDead is also possible.
    // We'll use a safe pattern:
    try {
      const isAlive = mod.GetSoldierState(pl, mod.SoldierStateBool.IsAlive);
      if (isAlive) alive++;
    } catch {
      // fallback: if no IsAlive, assume alive (so we don't false-wipe)
      alive++;
    }
  }

  return alive;
}

function checkForWipe(): void {
  if (!primaryPlayer || !playerTeam) return;
  if (phase === "Win" || phase === "Lose") return;

  const alive = countAliveOnTeam(playerTeam);

  if (alive === 0) {
    if (!wipeLatch) {
      wipeLatch = true;
      wipes += 1;

      if (wipes >= MAX_WIPES) {
        phase = "Lose";
        hideObjectiveIcon();
        disableAllIntel();
        notifyAll(msg(bf6Strings.missionLose));

        // Enemy team wins (best effort: pick opposite team using GetTeam with team ID)
        // Team 1 = GetTeam(1), Team 2 = GetTeam(2)
        const team1 = mod.GetTeam(1);
        const team2 = mod.GetTeam(2);
        const enemyTeam = playerTeam === team1 ? team2 : team1;
        mod.EndGameMode(enemyTeam);
        return;
      }

      // After a wipe, we keep current objective but reset its timer once someone redeploys.
      // (OnPlayerDeployed will clear the latch and restart objective timing)
    }
  } else {
    // someone is alive again -> allow future wipe counting
    wipeLatch = false;
  }
}

// ---------- Event Handlers

export function OnGameModeStarted(): void {
  resetRoundState();
}

export function OnPlayerDeployed(player: mod.Player): void {
  // First ever deploy = initialize mission owner + UI
  if (!started) {
    started = true;
    primaryPlayer = player;
    playerTeam = mod.GetTeam(player);

    createUIOnce(player);
    disableAllIntel();
    hideObjectiveIcon();

    startWarmup(player);
    return;
  }

  // After wipe / later deploys: if we were latched, unlock and restart objective timing
  if (wipeLatch) {
    wipeLatch = false;
    // restart objective timer if objective is active
    if (phase === "Objective" && activeIntelObjId !== null) {
      objectiveEndsAt = nowSeconds() + OBJECTIVE_TIME_SEC;
      showObjectiveIconAtInteractPoint(activeIntelObjId);
    }
  }
}

export function OnPlayerInteract(player: mod.Player, interactPoint: mod.InteractPoint): void {
  const objId = mod.GetObjId(interactPoint);

  // Only accept if this is the active intel
  if (phase !== "Objective") return;
  if (activeIntelObjId === null) return;
  if (objId !== activeIntelObjId) return;

  onIntelCollected(player, objId);
}

export function OngoingGlobal(): void {
  updateUI();
  checkForWipe();

  const t = nowSeconds();

  if (phase === "Warmup") {
    if (t >= warmupEndsAt) {
      startNextObjective();
    }
    return;
  }

  if (phase !== "Objective") return;
  if (activeIntelObjId === null) return;
  if (!primaryPlayer) return;

  if (t >= objectiveEndsAt) {
    failObjectiveAndAdvance();
  }
}
