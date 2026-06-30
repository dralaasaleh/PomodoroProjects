/* -------------------------------------------------------------
 * FocusFlow Core Application Script
 * Offline-first, Zero External Dependencies, Responsive Pomodoro
 * ------------------------------------------------------------- */

// Global Application State Object
const STATE = {
  // Timer Settings & Control
  timer: {
    workDuration: 25,       // minutes
    shortBreakDuration: 5,  // minutes
    longBreakDuration: 15,  // minutes
    sessionsCountTarget: 4, // count before long break
    autoStartBreaks: false,
    autoStartWork: false,
    
    // Active Timer Status
    status: 'idle',         // 'idle', 'running', 'paused'
    phase: 'work',          // 'work', 'short-break', 'long-break'
    timeRemaining: 1500,    // seconds (25 mins default)
    sessionsCompleted: 0,   // completed work sessions in the current cycle
    expectedEndTime: null,  // timestamp of end of current session
    timerIntervalId: null,  // setInterval reference
  },
  
  // Audio Config
  audio: {
    selectedAlarm: 'bell',  // 'bell', 'digital', 'chime', 'nature', 'alarm'
    volume: 80,             // 0-100%
    muted: false,
    screenFlash: true,
    vibrate: true,
    pushNotifications: false
  },

  // Visual Customizations
  theme: 'dark',            // 'light', 'dark', 'forest', 'ocean', 'sunset'
  accentColor: 'blue',      // 'blue', 'green', 'orange', 'pink', 'yellow', 'purple'
  fontSize: 'medium',       // 'small', 'medium', 'large'
  
  // Projects & Tasks Database
  projects: [],
  tasks: [],
  sessionsHistory: [],      // array of { id, timestamp, duration, phase, taskId, projectId }
  activeTaskId: null,       // currently linked task
  streak: {
    current: 0,
    longest: 0,
    lastSessionDate: null   // 'YYYY-MM-DD'
  },
  
  // App UI Helpers
  currentProjectId: null,   // active project tab
  onboarded: false,         // onboarding tutorial completed
  undoStack: []             // for restoring deleted tasks/projects
};

// Constant Accent Color Mappings (HSL and Hover offsets)
const ACCENTS = {
  blue: { hsl: '221, 83%, 53%', hover: '221, 83%, 45%', name: 'Classic Blue' },
  green: { hsl: '142, 70%, 45%', hover: '142, 70%, 37%', name: 'Emerald Green' },
  orange: { hsl: '24, 94%, 50%', hover: '24, 94%, 42%', name: 'Sunset Orange' },
  pink: { hsl: '330, 81%, 60%', hover: '330, 81%, 52%', name: 'Rose Pink' },
  yellow: { hsl: '43, 96%, 48%', hover: '43, 96%, 40%', name: 'Amber Yellow' },
  purple: { hsl: '262, 83%, 58%', hover: '262, 83%, 50%', name: 'Purple Violet' }
};

// Project Theme Colors
const PROJECT_COLORS = [
  '#3b82f6', // Blue
  '#10b981', // Green
  '#f59e0b', // Yellow
  '#ef4444', // Red
  '#8b5cf6', // Purple
  '#ec4899', // Pink
  '#14b8a6', // Teal
  '#f97316'  // Orange
];

// Audio Context reference for synthesizer
let audioCtx = null;

/**
 * Initialize audio context on first user interaction gesture.
 */
function getAudioContext() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
  return audioCtx;
}

// -------------------------------------------------------------
// WEB AUDIO API SYNTHESIZERS (Zero CDNs or File dependencies)
// -------------------------------------------------------------
const SYNTHS = {
  // 1. Brass Bell Synthesizer
  bell(ctx, volume) {
    const now = ctx.currentTime;
    const masterGain = ctx.createGain();
    masterGain.connect(ctx.destination);
    masterGain.gain.setValueAtTime(0, now);
    masterGain.gain.linearRampToValueAtTime(volume, now + 0.01);
    masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 2.0);

    const freqs = [850, 1075, 2200, 4400];
    const gains = [0.5, 0.3, 0.15, 0.05];

    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      oscGain.gain.setValueAtTime(gains[idx], now);
      
      osc.connect(oscGain);
      oscGain.connect(masterGain);
      osc.start(now);
      osc.stop(now + 2.0);
    });
  },

  // 2. Retro Digital Double Beep
  digital(ctx, volume) {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gainNode = ctx.createGain();

    osc.type = 'square';
    osc.frequency.setValueAtTime(880, now);
    
    gainNode.gain.setValueAtTime(0, now);
    // Beep 1
    gainNode.gain.linearRampToValueAtTime(volume, now + 0.01);
    gainNode.gain.setValueAtTime(volume, now + 0.1);
    gainNode.gain.setValueAtTime(0, now + 0.11);
    // Beep 2
    gainNode.gain.setValueAtTime(0, now + 0.18);
    gainNode.gain.linearRampToValueAtTime(volume, now + 0.19);
    gainNode.gain.setValueAtTime(volume, now + 0.28);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);

    osc.connect(gainNode);
    gainNode.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.35);
  },

  // 3. Crystal Chime Ascending Arpeggio
  chime(ctx, volume) {
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.50]; // C5, E5, G5, C6
    
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.12);
      
      oscGain.gain.setValueAtTime(0, now + idx * 0.12);
      oscGain.gain.linearRampToValueAtTime(volume * 0.5, now + idx * 0.12 + 0.01);
      oscGain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.12 + 0.8);
      
      osc.connect(oscGain);
      oscGain.connect(ctx.destination);
      osc.start(now + idx * 0.12);
      osc.stop(now + idx * 0.12 + 0.9);
    });
  },

  // 4. Forest Winds Ambient Sweeps
  nature(ctx, volume) {
    const now = ctx.currentTime;
    const frequencies = [329.63, 440.00, 493.88, 659.25]; // E4, A4, B4, E5 (pentatonic chord)
    
    frequencies.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();
      
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.15);
      osc.frequency.linearRampToValueAtTime(freq + 4, now + idx * 0.15 + 0.6);
      osc.frequency.linearRampToValueAtTime(freq - 4, now + idx * 0.15 + 1.2);
      
      gainNode.gain.setValueAtTime(0, now + idx * 0.15);
      gainNode.gain.linearRampToValueAtTime(volume * 0.35, now + idx * 0.15 + 0.3); // soft attack
      gainNode.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.15 + 2.0); // slow decay
      
      osc.connect(gainNode);
      gainNode.connect(ctx.destination);
      osc.start(now + idx * 0.15);
      osc.stop(now + idx * 0.15 + 2.1);
    });
  },

  // 5. Pulsing Alarm Buzz
  alarm(ctx, volume) {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gainNode = ctx.createGain();
    
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(580, now);
    
    gainNode.gain.setValueAtTime(0, now);
    
    // 4 sharp pulses
    for (let i = 0; i < 4; i++) {
      const start = now + i * 0.3;
      gainNode.gain.setValueAtTime(0, start);
      gainNode.gain.linearRampToValueAtTime(volume, start + 0.01);
      gainNode.gain.setValueAtTime(volume, start + 0.18);
      gainNode.gain.linearRampToValueAtTime(0, start + 0.2);
    }
    
    osc.connect(gainNode);
    gainNode.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 1.3);
  }
};

/**
 * Triggers the alarm synth sound based on state settings.
 */
function playAlarmSound() {
  if (STATE.audio.muted) return;
  try {
    const ctx = getAudioContext();
    const volumeFraction = STATE.audio.volume / 100;
    const synthFn = SYNTHS[STATE.audio.selectedAlarm] || SYNTHS.bell;
    synthFn(ctx, volumeFraction);
  } catch (e) {
    console.error("Audio Context playback failed or blocked: ", e);
  }
}

// -------------------------------------------------------------
// CORE LOCALSTORAGE SAVING & INITIALIZATION
// -------------------------------------------------------------
const STORAGE_KEY = 'focusflow_app_state_v1';

function saveStateToStorage() {
  try {
    // Avoid saving live timers interval references
    const stateToSave = JSON.parse(JSON.stringify(STATE));
    stateToSave.timer.timerIntervalId = null;
    stateToSave.undoStack = [];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stateToSave));
  } catch (e) {
    if (e.name === 'QuotaExceededError') {
      showToast("Storage quota exceeded! Delete some history or projects.", true);
    } else {
      console.error("Failed to save state to localStorage: ", e);
    }
  }
}

function loadStateFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      loadDefaultSeedData();
      return;
    }
    const parsed = JSON.parse(raw);
    
    // Safely deep merge storage with STATE defaults to prevent crashes on schema changes
    Object.assign(STATE.timer, parsed.timer);
    Object.assign(STATE.audio, parsed.audio);
    STATE.theme = parsed.theme || 'dark';
    STATE.accentColor = parsed.accentColor || 'blue';
    STATE.fontSize = parsed.fontSize || 'medium';
    STATE.projects = parsed.projects || [];
    STATE.tasks = parsed.tasks || [];
    STATE.sessionsHistory = parsed.sessionsHistory || [];
    STATE.activeTaskId = parsed.activeTaskId || null;
    STATE.currentProjectId = parsed.currentProjectId || null;
    STATE.onboarded = parsed.onboarded || false;
    STATE.streak = parsed.streak || { current: 0, longest: 0, lastSessionDate: null };
    
    // Always make sure timer is reset on cold reload
    STATE.timer.status = 'idle';
    STATE.timer.expectedEndTime = null;
    STATE.timer.timerIntervalId = null;
    STATE.timer.timeRemaining = STATE.timer.workDuration * 60;
  } catch (e) {
    console.error("Error reading localStorage, loading default data.", e);
    loadDefaultSeedData();
  }
}

function loadDefaultSeedData() {
  STATE.projects = [
    { id: 'proj-inbox', name: 'Inbox', color: '#3b82f6', archived: false, order: 0 },
    { id: 'proj-study', name: 'Personal Study', color: '#10b981', archived: false, order: 1 }
  ];
  
  STATE.tasks = [
    {
      id: 'task-1',
      projectId: 'proj-inbox',
      name: 'Read FocusFlow onboarding guide',
      description: 'Review features and customized settings',
      priority: 'high',
      dueDate: getTodayDateString(),
      estimatedPomodoros: 1,
      completedPomodoros: 0,
      status: 'pending',
      order: 0
    },
    {
      id: 'task-2',
      projectId: 'proj-study',
      name: 'Review computer systems chapter 3',
      description: 'Focus on machine level representation of programs',
      priority: 'medium',
      dueDate: '',
      estimatedPomodoros: 3,
      completedPomodoros: 1,
      status: 'in-progress',
      order: 0
    }
  ];
  
  STATE.currentProjectId = 'proj-inbox';
  STATE.timer.timeRemaining = STATE.timer.workDuration * 60;
  saveStateToStorage();
}

// -------------------------------------------------------------
// TIMER CONTROL LOGIC
// -------------------------------------------------------------
function startTimerLoop() {
  if (STATE.timer.timerIntervalId) clearInterval(STATE.timer.timerIntervalId);
  
  STATE.timer.status = 'running';
  // Define completion timestamp for accuracy in background/locked states
  STATE.timer.expectedEndTime = Date.now() + STATE.timer.timeRemaining * 1000;
  
  STATE.timer.timerIntervalId = setInterval(tickTimer, 200);
  updatePlayPauseBtnUI();
  saveStateToStorage();
}

function pauseTimerLoop() {
  if (STATE.timer.timerIntervalId) {
    clearInterval(STATE.timer.timerIntervalId);
    STATE.timer.timerIntervalId = null;
  }
  STATE.timer.status = 'paused';
  updatePlayPauseBtnUI();
  saveStateToStorage();
}

function resetTimerState() {
  if (STATE.timer.timerIntervalId) {
    clearInterval(STATE.timer.timerIntervalId);
    STATE.timer.timerIntervalId = null;
  }
  STATE.timer.status = 'idle';
  STATE.timer.expectedEndTime = null;
  
  // Set time remaining back to current phase length
  setTimerDurationForPhase();
  updateTimerCircleProgress(100);
  updateTimerDisplay();
  updatePlayPauseBtnUI();
  saveStateToStorage();
}

function setTimerDurationForPhase() {
  if (STATE.timer.phase === 'work') {
    STATE.timer.timeRemaining = STATE.timer.workDuration * 60;
  } else if (STATE.timer.phase === 'short-break') {
    STATE.timer.timeRemaining = STATE.timer.shortBreakDuration * 60;
  } else if (STATE.timer.phase === 'long-break') {
    STATE.timer.timeRemaining = STATE.timer.longBreakDuration * 60;
  }
}

function tickTimer() {
  if (STATE.timer.status !== 'running' || !STATE.timer.expectedEndTime) return;
  
  const now = Date.now();
  const diffSeconds = Math.ceil((STATE.timer.expectedEndTime - now) / 1000);
  
  if (diffSeconds > 0) {
    STATE.timer.timeRemaining = diffSeconds;
    updateTimerDisplay();
    
    // Circular SVG dash offset calculation
    let maxDuration = 1500;
    if (STATE.timer.phase === 'work') maxDuration = STATE.timer.workDuration * 60;
    else if (STATE.timer.phase === 'short-break') maxDuration = STATE.timer.shortBreakDuration * 60;
    else if (STATE.timer.phase === 'long-break') maxDuration = STATE.timer.longBreakDuration * 60;
    
    const percentage = (STATE.timer.timeRemaining / maxDuration) * 100;
    updateTimerCircleProgress(percentage);
  } else {
    // Session completed!
    STATE.timer.timeRemaining = 0;
    updateTimerDisplay();
    updateTimerCircleProgress(0);
    timerPhaseCompleted();
  }
}

/**
 * Switches phases and handles notifications and task achievements.
 */
function timerPhaseCompleted() {
  pauseTimerLoop();
  playAlarmSound();
  triggerVisualAlert();
  
  const completedPhase = STATE.timer.phase;
  
  if (completedPhase === 'work') {
    STATE.timer.sessionsCompleted++;
    
    // Log history and increment linked active task
    const durationMins = STATE.timer.workDuration;
    logCompletedSession(durationMins);
    incrementActiveTaskPomodoro();
    updateStreakData();
    
    // Determine next phase
    if (STATE.timer.sessionsCompleted >= STATE.timer.sessionsCountTarget) {
      STATE.timer.phase = 'long-break';
      STATE.timer.sessionsCompleted = 0;
      showToast("Time for a long break! Grab a drink. 🥤");
      sendPushNotification("Work Done!", "Time for a long break.");
    } else {
      STATE.timer.phase = 'short-break';
      showToast("Work session complete! Take a breather. ☕");
      sendPushNotification("Work Done!", "Time for a short break.");
    }
  } else {
    // Break finished
    STATE.timer.phase = 'work';
    showToast("Break over! Ready to focus? 💪");
    sendPushNotification("Break Finished!", "Ready to focus on your tasks?");
  }
  
  // Set durations for new phase
  setTimerDurationForPhase();
  updateTimerDisplay();
  updateTimerCircleProgress(100);
  updatePhasePillUI();
  
  // Auto Start next cycle logic
  if (completedPhase === 'work' && STATE.timer.autoStartBreaks) {
    setTimeout(startTimerLoop, 1000);
  } else if (completedPhase !== 'work' && STATE.timer.autoStartWork) {
    setTimeout(startTimerLoop, 1000);
  }
  
  // Re-draw stats dashboard
  renderStatsView();
  saveStateToStorage();
}

function skipTimerPhase() {
  pauseTimerLoop();
  if (STATE.timer.phase === 'work') {
    if (STATE.timer.sessionsCompleted + 1 >= STATE.timer.sessionsCountTarget) {
      STATE.timer.phase = 'long-break';
      STATE.timer.sessionsCompleted = 0;
    } else {
      STATE.timer.phase = 'short-break';
      STATE.timer.sessionsCompleted++;
    }
  } else {
    STATE.timer.phase = 'work';
  }
  setTimerDurationForPhase();
  updateTimerDisplay();
  updateTimerCircleProgress(100);
  updatePhasePillUI();
  saveStateToStorage();
}

/**
 * Handles Page Visibility API syncing for lock-screens/background tabs.
 */
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    // Tab went background. Just keep interval ticking, but we rely on timestamps on resume.
  } else {
    // Tab resumed. Recalculate remaining time from epoch timestamp.
    if (STATE.timer.status === 'running' && STATE.timer.expectedEndTime) {
      const now = Date.now();
      const diffSeconds = Math.ceil((STATE.timer.expectedEndTime - now) / 1000);
      
      if (diffSeconds > 0) {
        STATE.timer.timeRemaining = diffSeconds;
        updateTimerDisplay();
      } else {
        STATE.timer.timeRemaining = 0;
        updateTimerDisplay();
        updateTimerCircleProgress(0);
        timerPhaseCompleted();
      }
    }
  }
});

// -------------------------------------------------------------
// STREAKS & HISTORY LOGGERS
// -------------------------------------------------------------
function logCompletedSession(durationMins) {
  const session = {
    id: 'sess-' + Date.now(),
    timestamp: Date.now(),
    duration: durationMins,
    phase: 'work',
    taskId: STATE.activeTaskId,
    projectId: STATE.activeTaskId ? getTaskProject(STATE.activeTaskId) : STATE.currentProjectId
  };
  
  STATE.sessionsHistory.push(session);
}

function getTaskProject(taskId) {
  const task = STATE.tasks.find(t => t.id === taskId);
  return task ? task.projectId : null;
}

function updateStreakData() {
  const todayStr = getTodayDateString();
  const lastSession = STATE.streak.lastSessionDate;
  
  if (lastSession === todayStr) {
    // Session already logged today, streak is safe.
    return;
  }
  
  const yesterdayStr = getYesterdayDateString();
  
  if (lastSession === yesterdayStr) {
    // Increment streak
    STATE.streak.current++;
  } else {
    // Reset streak
    STATE.streak.current = 1;
  }
  
  if (STATE.streak.current > STATE.streak.longest) {
    STATE.streak.longest = STATE.streak.current;
  }
  
  STATE.streak.lastSessionDate = todayStr;
  updateStreakDisplay();
}

function recalculateStreakOnLoad() {
  const todayStr = getTodayDateString();
  const lastSession = STATE.streak.lastSessionDate;
  
  if (!lastSession) {
    STATE.streak.current = 0;
    updateStreakDisplay();
    return;
  }
  
  const yesterdayStr = getYesterdayDateString();
  
  // If the last session is older than yesterday, streak is broken
  if (lastSession !== todayStr && lastSession !== yesterdayStr) {
    STATE.streak.current = 0;
  }
  updateStreakDisplay();
}

function incrementActiveTaskPomodoro() {
  if (!STATE.activeTaskId) return;
  const task = STATE.tasks.find(t => t.id === STATE.activeTaskId);
  if (task) {
    task.completedPomodoros++;
    if (task.completedPomodoros >= task.estimatedPomodoros && task.status !== 'completed') {
      task.status = 'completed';
      showToast(`Task Completed: ${task.name}! 🎉`);
    }
    renderTasksList();
  }
}

// -------------------------------------------------------------
// PROJECTS & TASKS MANAGEMENT
// -------------------------------------------------------------
function createProject(name, color) {
  const cleanName = name.trim();
  if (!cleanName) return false;
  
  const id = 'proj-' + Date.now();
  STATE.projects.push({
    id,
    name: cleanName,
    color,
    archived: false,
    order: STATE.projects.length
  });
  
  STATE.currentProjectId = id;
  saveStateToStorage();
  renderProjectSelectorPills();
  renderTasksList();
  return true;
}

function renameProject(id, newName) {
  const cleanName = newName.trim();
  if (!cleanName) return false;
  
  const project = STATE.projects.find(p => p.id === id);
  if (project) {
    project.name = cleanName;
    saveStateToStorage();
    renderProjectSelectorPills();
    renderTasksList();
    return true;
  }
  return false;
}

function archiveProject(id) {
  const project = STATE.projects.find(p => p.id === id);
  if (project) {
    project.archived = true;
    
    // Choose another non-archived project as current
    const active = STATE.projects.find(p => !p.archived);
    STATE.currentProjectId = active ? active.id : null;
    
    showToast(`Archived project "${project.name}"`, false, () => {
      project.archived = false;
      STATE.currentProjectId = project.id;
      saveStateToStorage();
      renderProjectSelectorPills();
      renderTasksList();
    });
    
    saveStateToStorage();
    renderProjectSelectorPills();
    renderTasksList();
  }
}

function deleteProject(id) {
  const projectIndex = STATE.projects.findIndex(p => p.id === id);
  if (projectIndex > -1) {
    const project = STATE.projects[projectIndex];
    
    // Copy tasks that will be deleted
    const tasksToDelete = STATE.tasks.filter(t => t.projectId === id);
    
    // Remove project
    STATE.projects.splice(projectIndex, 1);
    // Remove tasks
    STATE.tasks = STATE.tasks.filter(t => t.projectId !== id);
    
    // Check active task link
    if (STATE.activeTaskId && tasksToDelete.some(t => t.id === STATE.activeTaskId)) {
      unlinkActiveTask();
    }
    
    // Select new project
    const active = STATE.projects.find(p => !p.archived);
    STATE.currentProjectId = active ? active.id : null;
    
    showToast(`Deleted project "${project.name}"`, false, () => {
      // Undo
      STATE.projects.splice(projectIndex, 0, project);
      STATE.tasks.push(...tasksToDelete);
      STATE.currentProjectId = project.id;
      saveStateToStorage();
      renderProjectSelectorPills();
      renderTasksList();
    });
    
    saveStateToStorage();
    renderProjectSelectorPills();
    renderTasksList();
  }
}

function createTask(fields) {
  const cleanName = fields.name.trim();
  if (!cleanName) return false;
  
  const id = 'task-' + Date.now();
  STATE.tasks.push({
    id,
    projectId: STATE.currentProjectId,
    name: cleanName,
    description: fields.description.trim(),
    priority: fields.priority,
    dueDate: fields.dueDate,
    estimatedPomodoros: Math.max(1, parseInt(fields.estimatedPomodoros) || 1),
    completedPomodoros: 0,
    status: fields.status,
    order: STATE.tasks.filter(t => t.projectId === STATE.currentProjectId).length
  });
  
  saveStateToStorage();
  renderTasksList();
  return true;
}

function updateTask(id, fields) {
  const cleanName = fields.name.trim();
  if (!cleanName) return false;
  
  const task = STATE.tasks.find(t => t.id === id);
  if (task) {
    task.name = cleanName;
    task.description = fields.description.trim();
    task.priority = fields.priority;
    task.dueDate = fields.dueDate;
    task.estimatedPomodoros = Math.max(1, parseInt(fields.estimatedPomodoros) || 1);
    task.status = fields.status;
    
    // If completed status changed
    if (task.status === 'completed' && id === STATE.activeTaskId) {
      unlinkActiveTask();
    }
    
    saveStateToStorage();
    renderTasksList();
    return true;
  }
  return false;
}

function toggleTaskComplete(id, completed) {
  const task = STATE.tasks.find(t => t.id === id);
  if (task) {
    task.status = completed ? 'completed' : 'pending';
    
    if (completed && id === STATE.activeTaskId) {
      unlinkActiveTask();
    }
    
    saveStateToStorage();
    renderTasksList();
  }
}

function deleteTask(id) {
  const taskIndex = STATE.tasks.findIndex(t => t.id === id);
  if (taskIndex > -1) {
    const task = STATE.tasks[taskIndex];
    STATE.tasks.splice(taskIndex, 1);
    
    if (id === STATE.activeTaskId) {
      unlinkActiveTask();
    }
    
    showToast(`Deleted task "${task.name}"`, false, () => {
      // Undo deletion
      STATE.tasks.splice(taskIndex, 0, task);
      saveStateToStorage();
      renderTasksList();
    });
    
    saveStateToStorage();
    renderTasksList();
  }
}

function linkTaskToTimer(id) {
  if (STATE.activeTaskId === id) {
    // Already active, unlink it
    unlinkActiveTask();
  } else {
    const task = STATE.tasks.find(t => t.id === id);
    if (task) {
      if (task.status === 'completed') {
        showToast("Cannot focus on completed tasks!");
        return;
      }
      STATE.activeTaskId = id;
      showToast(`Linked: Focus on "${task.name}"`);
    }
  }
  saveStateToStorage();
  renderTasksList();
  updateTimerLinkedTaskText();
}

function unlinkActiveTask() {
  STATE.activeTaskId = null;
  saveStateToStorage();
  renderTasksList();
  updateTimerLinkedTaskText();
}

// -------------------------------------------------------------
// DRAG & DROP REORDERING + ACCESSIBILITY REORDER ARROWS
// -------------------------------------------------------------
let draggedElementId = null;

function handleDragStart(e) {
  draggedElementId = this.getAttribute('data-id');
  this.classList.add('dragging');
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', draggedElementId);
}

function handleDragOver(e) {
  if (e.preventDefault) e.preventDefault();
  return false;
}

function handleDragEnter(e) {
  this.classList.add('drag-over');
}

function handleDragLeave(e) {
  this.classList.remove('drag-over');
}

function handleDrop(e) {
  e.stopPropagation();
  e.preventDefault();
  
  const targetId = this.getAttribute('data-id');
  if (draggedElementId !== targetId) {
    reorderTasks(draggedElementId, targetId);
  }
  this.classList.remove('drag-over');
  return false;
}

function handleDragEnd(e) {
  this.classList.remove('dragging');
  // Clean up any remaining drop visual indicators
  document.querySelectorAll('.task-card').forEach(c => c.classList.remove('drag-over'));
}

/**
 * Reorders task objects inside STATE database and re-renders them.
 */
function reorderTasks(sourceId, targetId) {
  const sourceTask = STATE.tasks.find(t => t.id === sourceId);
  const targetTask = STATE.tasks.find(t => t.id === targetId);
  
  if (!sourceTask || !targetTask || sourceTask.projectId !== targetTask.projectId) return;
  
  const projectTasks = STATE.tasks.filter(t => t.projectId === sourceTask.projectId);
  projectTasks.sort((a, b) => a.order - b.order);
  
  const sourceIdx = projectTasks.findIndex(t => t.id === sourceId);
  const targetIdx = projectTasks.findIndex(t => t.id === targetId);
  
  // Splice and move
  projectTasks.splice(sourceIdx, 1);
  projectTasks.splice(targetIdx, 0, sourceTask);
  
  // Re-assign order keys
  projectTasks.forEach((t, i) => {
    t.order = i;
  });
  
  saveStateToStorage();
  renderTasksList();
}

/**
 * Accessibility reordering arrows (Move up / down)
 */
function moveTaskOrder(id, direction) {
  const task = STATE.tasks.find(t => t.id === id);
  if (!task) return;
  
  const projectTasks = STATE.tasks.filter(t => t.projectId === task.projectId);
  projectTasks.sort((a, b) => a.order - b.order);
  
  const idx = projectTasks.findIndex(t => t.id === id);
  if (direction === 'up' && idx > 0) {
    // Swap order values
    const prev = projectTasks[idx - 1];
    const temp = prev.order;
    prev.order = task.order;
    task.order = temp;
  } else if (direction === 'down' && idx < projectTasks.length - 1) {
    // Swap order values
    const next = projectTasks[idx + 1];
    const temp = next.order;
    next.order = task.order;
    task.order = temp;
  }
  
  saveStateToStorage();
  renderTasksList();
}

// -------------------------------------------------------------
// UI RENDERING ENGINE & ACTIONS
// -------------------------------------------------------------

function switchTab(tabId) {
  document.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(i => {
    i.classList.remove('active');
    i.setAttribute('aria-selected', 'false');
  });
  
  const targetPane = document.getElementById(tabId);
  const targetNav = document.getElementById('nav-' + tabId.replace('tab-', ''));
  
  if (targetPane && targetNav) {
    targetPane.classList.add('active');
    targetNav.classList.add('active');
    targetNav.setAttribute('aria-selected', 'true');
    
    // Refresh views if moving to stats or tasks
    if (tabId === 'tab-stats') {
      renderStatsView();
    } else if (tabId === 'tab-tasks') {
      renderProjectSelectorPills();
      renderTasksList();
    }
  }
}

function updateTimerDisplay() {
  const timerEl = document.getElementById('timer-display');
  if (!timerEl) return;
  
  const m = Math.floor(STATE.timer.timeRemaining / 60).toString().padStart(2, '0');
  const s = (STATE.timer.timeRemaining % 60).toString().padStart(2, '0');
  
  const timeStr = `${m}:${s}`;
  timerEl.textContent = timeStr;
  
  // Set tab title
  const phaseLabel = STATE.timer.phase === 'work' ? 'Focus' : 'Break';
  document.title = `[${timeStr}] ${phaseLabel} | FocusFlow`;
}

function updateTimerCircleProgress(percent) {
  const circle = document.querySelector('.progress-ring__bar');
  if (!circle) return;
  
  // 603 is the circle circumference (radius 96 * 2 * PI = 603.18)
  const offset = 603 - (percent / 100) * 603;
  circle.style.strokeDashoffset = offset;
}

function updatePlayPauseBtnUI() {
  const btnIcon = document.getElementById('play-pause-icon');
  const btn = document.getElementById('btn-timer-toggle');
  
  if (!btnIcon || !btn) return;
  
  if (STATE.timer.status === 'running') {
    btnIcon.innerHTML = '<use href="#icon-pause"></use>';
    btn.setAttribute('aria-label', 'Pause Timer');
  } else {
    btnIcon.innerHTML = '<use href="#icon-play"></use>';
    btn.setAttribute('aria-label', 'Start Timer');
  }
}

function updatePhasePillUI() {
  const badge = document.getElementById('timer-phase-badge');
  const sessionText = document.getElementById('timer-session-progress');
  
  if (!badge || !sessionText) return;
  
  badge.className = 'phase-badge';
  
  if (STATE.timer.phase === 'work') {
    badge.textContent = 'Work Session';
    badge.classList.add('phase-work');
    document.querySelector('.progress-ring__bar').style.stroke = 'var(--accent-color)';
  } else if (STATE.timer.phase === 'short-break') {
    badge.textContent = 'Short Break';
    badge.classList.add('phase-break');
    document.querySelector('.progress-ring__bar').style.stroke = 'var(--priority-low)';
  } else if (STATE.timer.phase === 'long-break') {
    badge.textContent = 'Long Break';
    badge.classList.add('phase-longbreak');
    document.querySelector('.progress-ring__bar').style.stroke = 'var(--priority-medium)';
  }
  
  sessionText.textContent = `Session ${STATE.timer.sessionsCompleted + 1} of ${STATE.timer.sessionsCountTarget}`;
  
  // Update quick state chips active classes
  document.querySelectorAll('.quick-timer-states .btn-chip').forEach(c => c.classList.remove('active'));
  if (STATE.timer.phase === 'work') document.getElementById('quick-work').classList.add('active');
  else if (STATE.timer.phase === 'short-break') document.getElementById('quick-short-break').classList.add('active');
  else if (STATE.timer.phase === 'long-break') document.getElementById('quick-long-break').classList.add('active');
}

function updateTimerLinkedTaskText() {
  const textEl = document.getElementById('timer-task-focus-display');
  const bubble = document.getElementById('header-active-task-bubble');
  const bubbleText = document.getElementById('header-active-task-name');
  
  if (!textEl) return;
  
  if (STATE.activeTaskId) {
    const task = STATE.tasks.find(t => t.id === STATE.activeTaskId);
    if (task) {
      const label = `Focus: ${task.name}`;
      textEl.textContent = label;
      if (bubble && bubbleText) {
        bubbleText.textContent = task.name;
        bubble.style.display = 'flex';
      }
      return;
    }
  }
  
  textEl.textContent = 'Click focus icon on a task to link';
  if (bubble) bubble.style.display = 'none';
}

function updateStreakDisplay() {
  const badgeText = document.getElementById('streak-count');
  if (badgeText) {
    badgeText.textContent = STATE.streak.current;
  }
}

/**
 * Render Project Tab Carousel Pills
 */
function renderProjectSelectorPills() {
  const list = document.getElementById('projects-tab-list');
  if (!list) return;
  
  list.innerHTML = '';
  
  const activeProjects = STATE.projects.filter(p => !p.archived);
  activeProjects.sort((a, b) => a.order - b.order);
  
  if (activeProjects.length === 0) {
    STATE.currentProjectId = null;
    document.getElementById('current-project-header-panel').style.display = 'none';
    document.getElementById('tasks-list-panel').style.display = 'none';
    document.getElementById('projects-empty-state').style.display = 'flex';
    return;
  }
  
  document.getElementById('current-project-header-panel').style.display = 'flex';
  document.getElementById('tasks-list-panel').style.display = 'flex';
  document.getElementById('projects-empty-state').style.display = 'none';
  
  // Set inbox project color defaults
  activeProjects.forEach(proj => {
    const btn = document.createElement('button');
    btn.className = `project-pill ${STATE.currentProjectId === proj.id ? 'active' : ''}`;
    btn.setAttribute('data-id', proj.id);
    btn.setAttribute('aria-label', `Select ${proj.name} project`);
    
    const dot = document.createElement('span');
    dot.className = 'project-pill-color-dot';
    dot.style.backgroundColor = proj.color;
    
    const label = document.createElement('span');
    label.textContent = proj.name;
    
    btn.appendChild(dot);
    btn.appendChild(label);
    
    btn.addEventListener('click', () => {
      STATE.currentProjectId = proj.id;
      renderProjectSelectorPills();
      renderTasksList();
      saveStateToStorage();
    });
    
    list.appendChild(btn);
  });
  
  // Render project header info
  const currProj = STATE.projects.find(p => p.id === STATE.currentProjectId);
  if (currProj) {
    document.getElementById('project-title').textContent = currProj.name;
    const count = STATE.tasks.filter(t => t.projectId === currProj.id && t.status !== 'completed').length;
    document.getElementById('project-task-count').textContent = `${count} active task${count !== 1 ? 's' : ''}`;
  }
}

/**
 * Render Task Cards for currently selected project.
 */
let taskFilter = 'active'; // 'active', 'completed'

function renderTasksList() {
  const ul = document.getElementById('tasks-ul');
  const emptyView = document.getElementById('tasks-empty-state');
  
  if (!ul || !emptyView) return;
  
  ul.innerHTML = '';
  
  if (!STATE.currentProjectId) {
    emptyView.style.display = 'flex';
    return;
  }
  
  const projectTasks = STATE.tasks.filter(t => t.projectId === STATE.currentProjectId);
  projectTasks.sort((a, b) => a.order - b.order);
  
  // Apply tab filters
  const filtered = projectTasks.filter(t => {
    if (taskFilter === 'completed') return t.status === 'completed';
    return t.status !== 'completed';
  });
  
  if (filtered.length === 0) {
    emptyView.style.display = 'flex';
    ul.style.display = 'none';
    return;
  }
  
  emptyView.style.display = 'none';
  ul.style.display = 'flex';
  
  filtered.forEach((task, idx) => {
    const li = document.createElement('li');
    li.className = `task-card ${task.status === 'completed' ? 'completed' : ''}`;
    li.style.setProperty('--priority-color', `var(--priority-${task.priority})`);
    li.setAttribute('draggable', taskFilter === 'active' ? 'true' : 'false');
    li.setAttribute('data-id', task.id);
    
    // Wire drag & drop event listeners (only when not completed)
    if (taskFilter === 'active') {
      li.addEventListener('dragstart', handleDragStart);
      li.addEventListener('dragover', handleDragOver);
      li.addEventListener('dragenter', handleDragEnter);
      li.addEventListener('dragleave', handleDragLeave);
      li.addEventListener('drop', handleDrop);
      li.addEventListener('dragend', handleDragEnd);
    }
    
    // Top Row
    const topRow = document.createElement('div');
    topRow.className = 'task-card-row-top';
    
    // Custom Checkbox
    const checkWrap = document.createElement('label');
    checkWrap.className = 'task-checkbox-wrapper';
    checkWrap.setAttribute('aria-label', `Mark "${task.name}" as ${task.status === 'completed' ? 'incomplete' : 'complete'}`);
    
    const checkInput = document.createElement('input');
    checkInput.type = 'checkbox';
    checkInput.className = 'task-checkbox-input';
    checkInput.checked = task.status === 'completed';
    checkInput.addEventListener('change', (e) => {
      toggleTaskComplete(task.id, e.target.checked);
    });
    
    const checkCustom = document.createElement('span');
    checkCustom.className = 'task-checkbox-custom';
    checkCustom.innerHTML = '<svg class="icon"><use href="#icon-check"></use></svg>';
    
    checkWrap.appendChild(checkInput);
    checkWrap.appendChild(checkCustom);
    topRow.appendChild(checkWrap);
    
    // Text Metadata Info
    const infoMain = document.createElement('div');
    infoMain.className = 'task-info-main';
    
    const title = document.createElement('h4');
    title.className = 'task-card-title';
    title.textContent = task.name;
    infoMain.appendChild(title);
    
    if (task.description) {
      const desc = document.createElement('p');
      desc.className = 'task-card-desc';
      desc.textContent = task.description;
      infoMain.appendChild(desc);
    }
    
    // Badges
    const badgesRow = document.createElement('div');
    badgesRow.className = 'task-badges-row';
    
    const pBadge = document.createElement('span');
    pBadge.className = `badge badge-priority badge-priority-${task.priority}`;
    pBadge.textContent = task.priority;
    badgesRow.appendChild(pBadge);
    
    if (task.dueDate) {
      const dBadge = document.createElement('span');
      dBadge.className = 'badge badge-due';
      dBadge.textContent = formatHumanDate(task.dueDate);
      badgesRow.appendChild(dBadge);
    }
    
    infoMain.appendChild(badgesRow);
    topRow.appendChild(infoMain);
    
    // Reorder arrow buttons (Accessibility / mobile touch backup)
    if (taskFilter === 'active') {
      const orderControls = document.createElement('div');
      orderControls.className = 'task-order-buttons';
      
      const upBtn = document.createElement('button');
      upBtn.className = 'btn-order-arrow';
      upBtn.innerHTML = '<svg class="icon"><use href="#icon-chevron-up"></use></svg>';
      upBtn.setAttribute('aria-label', `Move ${task.name} up`);
      upBtn.disabled = idx === 0;
      upBtn.addEventListener('click', () => moveTaskOrder(task.id, 'up'));
      
      const downBtn = document.createElement('button');
      downBtn.className = 'btn-order-arrow';
      downBtn.innerHTML = '<svg class="icon"><use href="#icon-chevron-down"></use></svg>';
      downBtn.setAttribute('aria-label', `Move ${task.name} down`);
      downBtn.disabled = idx === filtered.length - 1;
      downBtn.addEventListener('click', () => moveTaskOrder(task.id, 'down'));
      
      orderControls.appendChild(upBtn);
      orderControls.appendChild(downBtn);
      topRow.appendChild(orderControls);
    }
    
    li.appendChild(topRow);
    
    // Bottom Action Bar
    const actionRow = document.createElement('div');
    actionRow.className = 'task-card-action-bar';
    
    const statsText = document.createElement('span');
    statsText.className = 'task-pomodoros-counter';
    statsText.innerHTML = `Pomos: <span class="task-pomodoro-count-highlight">${task.completedPomodoros}</span> / ${task.estimatedPomodoros}`;
    actionRow.appendChild(statsText);
    
    const rightActions = document.createElement('div');
    rightActions.className = 'task-card-actions';
    
    // Timer Link Button (only for active list)
    if (task.status !== 'completed') {
      const focusBtn = document.createElement('button');
      const isActive = STATE.activeTaskId === task.id;
      focusBtn.className = `btn-focus-task ${isActive ? 'active' : ''}`;
      focusBtn.innerHTML = '<svg class="icon"><use href="#icon-target"></use></svg>';
      focusBtn.setAttribute('title', isActive ? 'Unlink Active Focus' : 'Link Focus to Timer');
      focusBtn.setAttribute('aria-label', isActive ? `Unlink ${task.name} focus` : `Link ${task.name} to timer focus`);
      focusBtn.addEventListener('click', () => linkTaskToTimer(task.id));
      rightActions.appendChild(focusBtn);
    }
    
    const editBtn = document.createElement('button');
    editBtn.className = 'btn-text-icon';
    editBtn.innerHTML = '<svg class="icon"><use href="#icon-edit"></use></svg>';
    editBtn.setAttribute('aria-label', `Edit task ${task.name}`);
    editBtn.addEventListener('click', () => openTaskModal(task));
    rightActions.appendChild(editBtn);
    
    const delBtn = document.createElement('button');
    delBtn.className = 'btn-text-icon text-danger';
    delBtn.innerHTML = '<svg class="icon"><use href="#icon-delete"></use></svg>';
    delBtn.setAttribute('aria-label', `Delete task ${task.name}`);
    delBtn.addEventListener('click', () => deleteTask(task.id));
    rightActions.appendChild(delBtn);
    
    actionRow.appendChild(rightActions);
    
    // Progress Line representation
    const progTrack = document.createElement('div');
    progTrack.className = 'task-progress-track';
    
    const progFill = document.createElement('div');
    progFill.className = 'task-progress-fill';
    const percent = Math.min(100, (task.completedPomodoros / task.estimatedPomodoros) * 100);
    progFill.style.width = `${percent}%`;
    progTrack.appendChild(progFill);
    
    li.appendChild(progTrack);
    li.appendChild(actionRow);
    
    ul.appendChild(li);
  });
}

/**
 * Render analytical charts and panels in Dashboard tab.
 */
function renderStatsView() {
  const totalMinsToday = STATE.sessionsHistory
    .filter(s => isToday(s.timestamp))
    .reduce((acc, curr) => acc + curr.duration, 0);
  
  const hours = Math.floor(totalMinsToday / 60);
  const mins = totalMinsToday % 60;
  
  document.getElementById('stats-total-time').textContent = `${hours}h ${mins}m`;
  
  const sessionsCount = STATE.sessionsHistory.filter(s => isToday(s.timestamp) && s.phase === 'work').length;
  document.getElementById('stats-completed-sessions').textContent = sessionsCount;
  
  const tasksFinished = STATE.tasks.filter(t => t.status === 'completed' && t.dueDate === getTodayDateString()).length;
  document.getElementById('stats-completed-tasks').textContent = tasksFinished;
  
  document.getElementById('stats-streak-days').textContent = STATE.streak.current;
  
  renderWeeklyChart();
  renderProjectBreakdownStats();
  renderHistoryLogsList();
}

/**
 * Render customized HTML/CSS bar charts showing last 7 days metrics.
 */
function renderWeeklyChart() {
  const chart = document.getElementById('weekly-bar-chart');
  if (!chart) return;
  
  chart.innerHTML = '';
  
  const last7Days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    last7Days.push(d);
  }
  
  // Find max daily focus to scale bars proportionally
  const dailyDurations = last7Days.map(date => {
    return STATE.sessionsHistory
      .filter(s => isSameDay(new Date(s.timestamp), date))
      .reduce((acc, curr) => acc + curr.duration, 0);
  });
  
  const maxDayDuration = Math.max(60, ...dailyDurations); // base scale on min 60 mins
  
  last7Days.forEach((date, idx) => {
    const mins = dailyDurations[idx];
    const percentageHeight = (mins / maxDayDuration) * 100;
    
    const barContainer = document.createElement('div');
    barContainer.className = 'chart-bar-container';
    
    const fill = document.createElement('div');
    fill.className = 'chart-bar-fill';
    fill.style.height = `${percentageHeight}%`;
    
    const tooltip = document.createElement('span');
    tooltip.className = 'chart-tooltip';
    tooltip.textContent = `${mins} mins`;
    fill.appendChild(tooltip);
    
    const label = document.createElement('span');
    label.className = 'chart-bar-label';
    label.textContent = date.toLocaleDateString(undefined, { weekday: 'short' });
    
    barContainer.appendChild(fill);
    barContainer.appendChild(label);
    chart.appendChild(barContainer);
  });
}

function renderProjectBreakdownStats() {
  const list = document.getElementById('project-time-list');
  if (!list) return;
  
  list.innerHTML = '';
  
  if (STATE.projects.length === 0) {
    list.innerHTML = '<p class="text-center" style="font-size:0.85rem; color:var(--text-muted);">No project statistics recorded yet.</p>';
    return;
  }
  
  // Compute total time invested per project
  const projectMins = {};
  STATE.projects.forEach(p => {
    projectMins[p.id] = 0;
  });
  
  STATE.sessionsHistory.forEach(s => {
    if (s.projectId && projectMins[s.projectId] !== undefined) {
      projectMins[s.projectId] += s.duration;
    }
  });
  
  // Find max time to scale bar lengths
  const maxTime = Math.max(1, ...Object.values(projectMins));
  
  STATE.projects.forEach(p => {
    const mins = projectMins[p.id] || 0;
    const percentWidth = (mins / maxTime) * 100;
    
    const row = document.createElement('div');
    row.className = 'project-stats-row';
    
    const info = document.createElement('div');
    info.className = 'project-stats-info';
    
    const nameSpan = document.createElement('span');
    nameSpan.className = 'project-stats-name';
    nameSpan.innerHTML = `<span class="project-pill-color-dot" style="background-color: ${p.color};"></span>${p.name}`;
    
    const timeSpan = document.createElement('span');
    timeSpan.className = 'project-stats-time';
    timeSpan.textContent = `${mins}m`;
    
    info.appendChild(nameSpan);
    info.appendChild(timeSpan);
    row.appendChild(info);
    
    const track = document.createElement('div');
    track.className = 'project-stats-bar-track';
    
    const fill = document.createElement('div');
    fill.className = 'project-stats-bar-fill';
    fill.style.width = `${percentWidth}%`;
    fill.style.backgroundColor = p.color;
    
    track.appendChild(fill);
    row.appendChild(track);
    
    list.appendChild(row);
  });
}

function renderHistoryLogsList() {
  const ul = document.getElementById('session-history-ul');
  if (!ul) return;
  
  ul.innerHTML = '';
  
  // Display last 15 focus sessions in descending order
  const logs = [...STATE.sessionsHistory].reverse().slice(0, 15);
  
  if (logs.length === 0) {
    ul.innerHTML = '<p class="text-center" style="font-size:0.85rem; color:var(--text-muted); margin-top:20px;">No session logs recorded yet.</p>';
    return;
  }
  
  logs.forEach(log => {
    const li = document.createElement('li');
    li.className = 'history-li';
    
    const info = document.createElement('div');
    
    const taskName = log.taskId ? (STATE.tasks.find(t => t.id === log.taskId)?.name || "Deleted Task") : "General Focus";
    const taskTitle = document.createElement('div');
    taskTitle.className = 'history-li-task';
    taskTitle.textContent = taskName;
    
    const project = STATE.projects.find(p => p.id === log.projectId);
    const projLabel = document.createElement('span');
    projLabel.className = 'history-li-project';
    projLabel.textContent = project ? project.name : "Inbox";
    
    info.appendChild(taskTitle);
    info.appendChild(projLabel);
    li.appendChild(info);
    
    const meta = document.createElement('div');
    meta.style.textAlign = 'right';
    
    const timeVal = document.createElement('div');
    timeVal.className = 'history-li-time';
    timeVal.textContent = formatHumanTime(log.timestamp);
    
    const durVal = document.createElement('span');
    durVal.style.fontSize = '0.72rem';
    durVal.style.color = 'var(--accent-color)';
    durVal.style.fontWeight = '700';
    durVal.textContent = `+${log.duration} mins`;
    
    meta.appendChild(timeVal);
    meta.appendChild(durVal);
    li.appendChild(meta);
    
    ul.appendChild(li);
  });
}

// -------------------------------------------------------------
// SOUND ALERTS & SCREEN FLASH EFFECTS
// -------------------------------------------------------------
function triggerVisualAlert() {
  if (!STATE.audio.screenFlash) return;
  const overlay = document.getElementById('screen-flash');
  if (overlay) {
    overlay.classList.add('active');
    setTimeout(() => {
      overlay.classList.remove('active');
    }, 4500);
  }
  
  if (STATE.audio.vibrate && navigator.vibrate) {
    // Vibrate phone: pulse pattern [buzz 300ms, pause 100ms, buzz 300ms]
    navigator.vibrate([300, 100, 300]);
  }
}

// -------------------------------------------------------------
// SYSTEM PUSH NOTIFICATIONS (Notifications API)
// -------------------------------------------------------------
function requestNotificationPermissionsOnToggle() {
  const checkbox = document.getElementById('set-alert-notifications');
  if (!checkbox) return;
  
  if (checkbox.checked) {
    if (!("Notification" in window)) {
      showToast("Notifications not supported in this browser.");
      checkbox.checked = false;
      STATE.audio.pushNotifications = false;
      return;
    }
    
    if (Notification.permission === "granted") {
      STATE.audio.pushNotifications = true;
      showToast("Push notifications enabled!");
    } else if (Notification.permission !== "denied") {
      Notification.requestPermission().then(permission => {
        if (permission === "granted") {
          STATE.audio.pushNotifications = true;
          showToast("Push notifications enabled!");
        } else {
          checkbox.checked = false;
          STATE.audio.pushNotifications = false;
          showToast("Notification permission denied by user.");
        }
      });
    } else {
      checkbox.checked = false;
      STATE.audio.pushNotifications = false;
      showToast("Notification permissions blocked in browser settings.");
    }
  } else {
    STATE.audio.pushNotifications = false;
    showToast("Push notifications disabled.");
  }
  saveStateToStorage();
}

function sendPushNotification(title, message) {
  if (!STATE.audio.pushNotifications) return;
  if ("Notification" in window && Notification.permission === "granted") {
    // Basic Notification trigger
    new Notification(title, {
      body: message,
      icon: 'favicon.ico' // fallback path
    });
  }
}

// -------------------------------------------------------------
// VISUAL STYLE THEMES & ACCENTS ENGINES
// -------------------------------------------------------------
function applyVisualCustomizations() {
  // Theme Attribute
  document.documentElement.setAttribute('data-theme', STATE.theme);
  
  // Font Size Attribute
  document.documentElement.setAttribute('data-font-size', STATE.fontSize);
  
  // Accent HSL Variables
  const colorSpec = ACCENTS[STATE.accentColor] || ACCENTS.blue;
  document.documentElement.style.setProperty('--accent-color-hsl', colorSpec.hsl);
  document.documentElement.style.setProperty('--accent-color', `hsl(${colorSpec.hsl})`);
  document.documentElement.style.setProperty('--accent-color-light', `hsla(${colorSpec.hsl}, 0.12)`);
  document.documentElement.style.setProperty('--accent-color-hover', `hsl(${colorSpec.hover})`);
}

function renderAccentSelectorPalette() {
  const container = document.getElementById('accent-color-palette');
  if (!container) return;
  
  container.innerHTML = '';
  
  Object.keys(ACCENTS).forEach(key => {
    const spec = ACCENTS[key];
    const btn = document.createElement('button');
    btn.className = `accent-btn ${STATE.accentColor === key ? 'active' : ''}`;
    btn.style.backgroundColor = `hsl(${spec.hsl})`;
    btn.setAttribute('title', spec.name);
    btn.setAttribute('aria-label', `Set ${spec.name} accent`);
    
    btn.addEventListener('click', () => {
      STATE.accentColor = key;
      applyVisualCustomizations();
      renderAccentSelectorPalette();
      // Re-fill SVG timer bars to new active color HSL
      updatePhasePillUI();
      saveStateToStorage();
    });
    
    container.appendChild(btn);
  });
}

function populateProjectColorSelector() {
  const container = document.getElementById('project-color-selector');
  if (!container) return;
  
  container.innerHTML = '';
  
  PROJECT_COLORS.forEach(color => {
    const dot = document.createElement('span');
    dot.className = 'color-dot-choice';
    dot.style.backgroundColor = color;
    
    if (document.getElementById('project-input-color').value === color) {
      dot.classList.add('active');
    }
    
    dot.addEventListener('click', () => {
      document.querySelectorAll('.color-dot-choice').forEach(d => d.classList.remove('active'));
      dot.classList.add('active');
      document.getElementById('project-input-color').value = color;
    });
    
    container.appendChild(dot);
  });
}

// -------------------------------------------------------------
// TOAST NOTIFICATIONS & UNDO SYSTEM
// -------------------------------------------------------------
function showToast(message, isPersistent = false, undoCallback = null) {
  const container = document.getElementById('toast-container');
  if (!container) return;
  
  const toast = document.createElement('div');
  toast.className = 'toast';
  
  const text = document.createElement('span');
  text.className = 'toast-message';
  text.textContent = message;
  toast.appendChild(text);
  
  if (undoCallback) {
    const undoBtn = document.createElement('button');
    undoBtn.className = 'toast-btn-undo';
    undoBtn.textContent = 'Undo';
    undoBtn.addEventListener('click', () => {
      undoCallback();
      toast.remove();
    });
    toast.appendChild(undoBtn);
  }
  
  // Timeout progress bar (expires in 5s unless persistent)
  if (!isPersistent) {
    const prog = document.createElement('span');
    prog.className = 'toast-progress';
    toast.appendChild(prog);
    
    setTimeout(() => {
      toast.style.animation = 'fade-in 0.2s reverse forwards';
      setTimeout(() => {
        toast.remove();
      }, 200);
    }, 5000);
  }
  
  container.appendChild(toast);
}

// -------------------------------------------------------------
// MODALS (TASK & PROJECT BUILDERS)
// -------------------------------------------------------------
function openTaskModal(task = null) {
  const modal = document.getElementById('modal-task');
  const title = document.getElementById('modal-task-title');
  const btnSave = document.getElementById('btn-task-save');
  
  if (!modal || !title || !btnSave) return;
  
  // Clear error messages
  clearTaskFormErrors();
  
  if (task) {
    title.textContent = 'Edit Task';
    btnSave.textContent = 'Save Changes';
    document.getElementById('task-edit-id').value = task.id;
    document.getElementById('task-input-name').value = task.name;
    document.getElementById('task-input-desc').value = task.description;
    document.getElementById('task-input-priority').value = task.priority;
    document.getElementById('task-input-due').value = task.dueDate;
    document.getElementById('task-input-est').value = task.estimatedPomodoros;
    document.getElementById('task-input-status').value = task.status;
  } else {
    title.textContent = 'Add New Task';
    btnSave.textContent = 'Create Task';
    document.getElementById('task-edit-id').value = '';
    document.getElementById('task-input-name').value = '';
    document.getElementById('task-input-desc').value = '';
    document.getElementById('task-input-priority').value = 'medium';
    document.getElementById('task-input-due').value = '';
    document.getElementById('task-input-est').value = '1';
    document.getElementById('task-input-status').value = 'pending';
  }
  
  modal.style.display = 'flex';
  document.getElementById('task-input-name').focus();
}

function closeTaskModal() {
  document.getElementById('modal-task').style.display = 'none';
}

function openProjectModal(project = null) {
  const modal = document.getElementById('modal-project');
  const title = document.getElementById('modal-project-title');
  
  if (!modal || !title) return;
  
  document.getElementById('err-project-name').textContent = '';
  
  if (project) {
    title.textContent = 'Edit Project';
    document.getElementById('project-edit-id').value = project.id;
    document.getElementById('project-input-name').value = project.name;
    document.getElementById('project-input-color').value = project.color;
  } else {
    title.textContent = 'Create Project';
    document.getElementById('project-edit-id').value = '';
    document.getElementById('project-input-name').value = '';
    document.getElementById('project-input-color').value = '#3b82f6';
  }
  
  populateProjectColorSelector();
  modal.style.display = 'flex';
  document.getElementById('project-input-name').focus();
}

function closeProjectModal() {
  document.getElementById('modal-project').style.display = 'none';
}

function openConfirmModal(titleText, descText, confirmCallback) {
  const modal = document.getElementById('modal-confirm');
  const title = document.getElementById('modal-confirm-title');
  const desc = document.getElementById('modal-confirm-desc');
  const btnYes = document.getElementById('btn-confirm-yes');
  const btnCancel = document.getElementById('btn-confirm-cancel');
  
  if (!modal || !title || !desc || !btnYes || !btnCancel) return;
  
  title.textContent = titleText;
  desc.textContent = descText;
  
  // Clone button to sweep previous listeners
  const newYes = btnYes.cloneNode(true);
  btnYes.parentNode.replaceChild(newYes, btnYes);
  
  newYes.addEventListener('click', () => {
    confirmCallback();
    modal.style.display = 'none';
  });
  
  btnCancel.addEventListener('click', () => {
    modal.style.display = 'none';
  });
  
  modal.style.display = 'flex';
}

// -------------------------------------------------------------
// ONBOARDING / WALKTHROUGH FLOW
// -------------------------------------------------------------
let onboardStep = 1;

function checkOnboardingNecessity() {
  if (!STATE.onboarded) {
    onboardStep = 1;
    showOnboardingStep(1);
    document.getElementById('modal-onboarding').style.display = 'flex';
  }
}

function showOnboardingStep(stepNum) {
  const slides = document.querySelectorAll('.onboarding-slide');
  const dots = document.querySelectorAll('#onboard-dots .dot');
  
  slides.forEach(s => s.classList.remove('active'));
  dots.forEach(d => d.classList.remove('active'));
  
  const activeSlide = document.querySelector(`.onboarding-slide[data-step="${stepNum}"]`);
  const activeDot = dots[stepNum - 1];
  
  if (activeSlide && activeDot) {
    activeSlide.classList.add('active');
    activeDot.classList.add('active');
  }
  
  const nextBtn = document.getElementById('btn-onboard-next');
  if (stepNum === 4) {
    nextBtn.textContent = 'Get Started';
  } else {
    nextBtn.textContent = 'Next';
  }
}

function finishOnboarding() {
  STATE.onboarded = true;
  document.getElementById('modal-onboarding').style.display = 'none';
  saveStateToStorage();
  showToast("Onboarding complete! Enjoy FocusFlow!");
}

// -------------------------------------------------------------
// INPUT FORMS VALIDATION
// -------------------------------------------------------------
function clearTaskFormErrors() {
  document.getElementById('err-task-name').textContent = '';
  document.getElementById('err-task-est').textContent = '';
}

function validateTaskForm() {
  clearTaskFormErrors();
  let isValid = true;
  
  const name = document.getElementById('task-input-name').value.trim();
  if (!name) {
    document.getElementById('err-task-name').textContent = 'Task name is required';
    isValid = false;
  }
  
  const estVal = parseInt(document.getElementById('task-input-est').value) || 0;
  if (estVal <= 0 || estVal > 100) {
    document.getElementById('err-task-est').textContent = 'Estimations must be between 1 and 100';
    isValid = false;
  }
  
  return isValid;
}

function clearSettingsFormErrors() {
  document.getElementById('err-work-duration').textContent = '';
  document.getElementById('err-short-break').textContent = '';
  document.getElementById('err-long-break').textContent = '';
  document.getElementById('err-sessions-count').textContent = '';
}

function validateSettingsForm() {
  clearSettingsFormErrors();
  let isValid = true;
  
  const work = parseInt(document.getElementById('set-work-duration').value) || 0;
  if (work < 1 || work > 120) {
    document.getElementById('err-work-duration').textContent = 'Duration must be 1 to 120 mins';
    isValid = false;
  }
  
  const sBreak = parseInt(document.getElementById('set-short-break').value) || 0;
  if (sBreak < 1 || sBreak > 30) {
    document.getElementById('err-short-break').textContent = 'Break must be 1 to 30 mins';
    isValid = false;
  }
  
  const lBreak = parseInt(document.getElementById('set-long-break').value) || 0;
  if (lBreak < 1 || lBreak > 60) {
    document.getElementById('err-long-break').textContent = 'Break must be 1 to 60 mins';
    isValid = false;
  }
  
  const sess = parseInt(document.getElementById('set-sessions-count').value) || 0;
  if (sess < 1 || sess > 10) {
    document.getElementById('err-sessions-count').textContent = 'Count must be 1 to 10 cycles';
    isValid = false;
  }
  
  return isValid;
}

// -------------------------------------------------------------
// DATA EXPORT / IMPORT PORTABILITY
// -------------------------------------------------------------
function exportDataToJson() {
  try {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(localStorage.getItem(STORAGE_KEY));
    const dlAnchorElem = document.createElement('a');
    dlAnchorElem.setAttribute("href", dataStr);
    dlAnchorElem.setAttribute("download", `focusflow_backup_${getTodayDateString()}.json`);
    dlAnchorElem.click();
    showToast("Database exported successfully!");
  } catch (e) {
    showToast("Export failed! Local storage error.");
  }
}

function importDataFromJson(e) {
  const file = e.target.files[0];
  if (!file) return;
  
  const reader = new FileReader();
  reader.onload = function(evt) {
    try {
      const parsed = JSON.parse(evt.target.result);
      
      // Safety assertions to validate schema integrity
      if (!parsed.projects || !parsed.tasks || !parsed.timer) {
        showToast("Invalid JSON file schema! Import aborted.", true);
        return;
      }
      
      localStorage.setItem(STORAGE_KEY, evt.target.result);
      loadStateFromStorage();
      
      // Redraw UI components
      applyVisualCustomizations();
      renderAccentSelectorPalette();
      syncSettingsValuesToInputs();
      updatePhasePillUI();
      updateTimerDisplay();
      updateTimerLinkedTaskText();
      
      showToast("App database imported and restored!");
    } catch (err) {
      showToast("Invalid JSON formatting. Parsing failed.", true);
    }
  };
  reader.readAsText(file);
}

function resetApplicationData() {
  openConfirmModal(
    "Reset FocusFlow Database?",
    "This will permanently delete all projects, tasks, focus history logs, and streaks. There is no undo.",
    () => {
      localStorage.removeItem(STORAGE_KEY);
      STATE.projects = [];
      STATE.tasks = [];
      STATE.sessionsHistory = [];
      STATE.activeTaskId = null;
      STATE.currentProjectId = null;
      STATE.streak = { current: 0, longest: 0, lastSessionDate: null };
      STATE.onboarded = false;
      
      loadDefaultSeedData();
      
      // UI resets
      syncSettingsValuesToInputs();
      applyVisualCustomizations();
      renderAccentSelectorPalette();
      updatePhasePillUI();
      resetTimerState();
      updateTimerLinkedTaskText();
      
      showToast("App reset successfully!");
      checkOnboardingNecessity();
    }
  );
}

// -------------------------------------------------------------
// KEYBOARD SHORTCUTS CONTROLS
// -------------------------------------------------------------
document.addEventListener('keydown', (e) => {
  // Disable keyboard shortcuts when filling inputs or text areas
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) {
    return;
  }
  
  switch (e.code) {
    case 'Space':
      e.preventDefault();
      // Space Play / Pause
      if (STATE.timer.status === 'running') {
        pauseTimerLoop();
        showToast("Timer Paused");
      } else {
        startTimerLoop();
        showToast("Timer Started");
      }
      break;
    case 'Escape':
      e.preventDefault();
      // Escape Reset Timer
      resetTimerState();
      showToast("Timer Reset");
      break;
    case 'ArrowRight':
      e.preventDefault();
      // Right Arrow Skip Phase
      skipTimerPhase();
      showToast("Phase Skipped");
      break;
  }
});

// -------------------------------------------------------------
// EVENT LISTENERS & SETUP BINDING
// -------------------------------------------------------------
function syncSettingsValuesToInputs() {
  document.getElementById('set-work-duration').value = STATE.timer.workDuration;
  document.getElementById('set-short-break').value = STATE.timer.shortBreakDuration;
  document.getElementById('set-long-break').value = STATE.timer.longBreakDuration;
  document.getElementById('set-sessions-count').value = STATE.timer.sessionsCountTarget;
  document.getElementById('set-autostart-breaks').checked = STATE.timer.autoStartBreaks;
  document.getElementById('set-autostart-work').checked = STATE.timer.autoStartWork;
  
  // Audio UI inputs
  document.getElementById('set-alarm-tone').value = STATE.audio.selectedAlarm;
  document.getElementById('set-audio-volume').value = STATE.audio.volume;
  document.getElementById('volume-percentage-text').textContent = `${STATE.audio.volume}%`;
  document.getElementById('set-alert-flash').checked = STATE.audio.screenFlash;
  document.getElementById('set-alert-vibrate').checked = STATE.audio.vibrate;
  document.getElementById('set-alert-notifications').checked = STATE.audio.pushNotifications;
  
  // Set theme choices checks
  document.querySelectorAll('input[name="theme-choice"]').forEach(radio => {
    radio.checked = radio.value === STATE.theme;
  });
  
  // Sync mute icons
  updateMuteIconUI();
}

function updateMuteIconUI() {
  const icon = document.getElementById('mute-icon');
  if (icon) {
    icon.innerHTML = STATE.audio.muted 
      ? '<use href="#icon-volume-mute"></use>' 
      : '<use href="#icon-volume-up"></use>';
  }
}

function registerEventListeners() {
  // Bottom navbar tabs
  document.querySelectorAll('.app-nav-bar .nav-item').forEach(item => {
    item.addEventListener('click', () => {
      switchTab(item.getAttribute('data-tab'));
    });
  });
  
  // Timer quick phase change chips
  document.getElementById('quick-work').addEventListener('click', () => {
    pauseTimerLoop();
    STATE.timer.phase = 'work';
    resetTimerState();
    updatePhasePillUI();
  });
  document.getElementById('quick-short-break').addEventListener('click', () => {
    pauseTimerLoop();
    STATE.timer.phase = 'short-break';
    resetTimerState();
    updatePhasePillUI();
  });
  document.getElementById('quick-long-break').addEventListener('click', () => {
    pauseTimerLoop();
    STATE.timer.phase = 'long-break';
    resetTimerState();
    updatePhasePillUI();
  });
  
  // Timer buttons
  document.getElementById('btn-timer-toggle').addEventListener('click', () => {
    if (STATE.timer.status === 'running') pauseTimerLoop();
    else startTimerLoop();
  });
  document.getElementById('btn-timer-reset').addEventListener('click', resetTimerState);
  document.getElementById('btn-timer-skip').addEventListener('click', skipTimerPhase);
  
  // Project buttons
  document.getElementById('btn-add-project').addEventListener('click', () => openProjectModal());
  document.getElementById('btn-empty-create-project').addEventListener('click', () => openProjectModal());
  document.getElementById('btn-edit-project').addEventListener('click', () => {
    const proj = STATE.projects.find(p => p.id === STATE.currentProjectId);
    if (proj) openProjectModal(proj);
  });
  
  document.getElementById('btn-archive-project').addEventListener('click', () => {
    if (STATE.currentProjectId) archiveProject(STATE.currentProjectId);
  });
  
  document.getElementById('btn-delete-project').addEventListener('click', () => {
    if (STATE.currentProjectId) {
      const proj = STATE.projects.find(p => p.id === STATE.currentProjectId);
      openConfirmModal(
        `Delete Project "${proj.name}"?`,
        "This will permanently delete this project and all its tasks. Focus logs for this project will persist in stats.",
        () => {
          deleteProject(STATE.currentProjectId);
        }
      );
    }
  });
  
  // Task buttons
  document.getElementById('btn-create-task').addEventListener('click', () => openTaskModal());
  document.getElementById('btn-empty-create-task').addEventListener('click', () => openTaskModal());
  
  // Task filter toggles
  document.getElementById('filter-all').addEventListener('click', (e) => {
    document.getElementById('filter-completed').classList.remove('active');
    e.target.classList.add('active');
    taskFilter = 'active';
    renderTasksList();
  });
  
  document.getElementById('filter-completed').addEventListener('click', (e) => {
    document.getElementById('filter-all').classList.remove('active');
    e.target.classList.add('active');
    taskFilter = 'completed';
    renderTasksList();
  });
  
  // Modal forms saves
  document.getElementById('form-task-editor').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!validateTaskForm()) return;
    
    const id = document.getElementById('task-edit-id').value;
    const fields = {
      name: document.getElementById('task-input-name').value,
      description: document.getElementById('task-input-desc').value,
      priority: document.getElementById('task-input-priority').value,
      dueDate: document.getElementById('task-input-due').value,
      estimatedPomodoros: document.getElementById('task-input-est').value,
      status: document.getElementById('task-input-status').value
    };
    
    let ok = false;
    if (id) {
      ok = updateTask(id, fields);
    } else {
      ok = createTask(fields);
    }
    
    if (ok) {
      closeTaskModal();
    }
  });
  
  document.getElementById('form-project-editor').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = document.getElementById('project-input-name').value.trim();
    if (!name) {
      document.getElementById('err-project-name').textContent = 'Project name is required';
      return;
    }
    
    const id = document.getElementById('project-edit-id').value;
    const color = document.getElementById('project-input-color').value;
    
    let ok = false;
    if (id) {
      ok = renameProject(id, name);
      // Update color representation
      const p = STATE.projects.find(x => x.id === id);
      if (p) p.color = color;
      saveStateToStorage();
      renderProjectSelectorPills();
      renderTasksList();
    } else {
      ok = createProject(name, color);
    }
    
    if (ok) {
      closeProjectModal();
    }
  });
  
  // Form cancels
  document.getElementById('btn-task-cancel').addEventListener('click', closeTaskModal);
  document.getElementById('btn-project-cancel').addEventListener('click', closeProjectModal);
  
  // Settings Live Customization listeners
  document.querySelectorAll('input[name="theme-choice"]').forEach(radio => {
    radio.addEventListener('change', (e) => {
      STATE.theme = e.target.value;
      applyVisualCustomizations();
      saveStateToStorage();
    });
  });
  
  document.querySelectorAll('.segmented-control button').forEach(btn => {
    btn.addEventListener('click', (e) => {
      document.querySelectorAll('.segmented-control button').forEach(b => b.classList.remove('active'));
      e.target.classList.add('active');
      STATE.fontSize = e.target.getAttribute('data-scale');
      applyVisualCustomizations();
      saveStateToStorage();
    });
  });
  
  // Timer Settings Inputs updates
  const setInputs = ['set-work-duration', 'set-short-break', 'set-long-break', 'set-sessions-count'];
  setInputs.forEach(id => {
    document.getElementById(id).addEventListener('change', () => {
      if (validateSettingsForm()) {
        STATE.timer.workDuration = parseInt(document.getElementById('set-work-duration').value);
        STATE.timer.shortBreakDuration = parseInt(document.getElementById('set-short-break').value);
        STATE.timer.longBreakDuration = parseInt(document.getElementById('set-long-break').value);
        STATE.timer.sessionsCountTarget = parseInt(document.getElementById('set-sessions-count').value);
        
        // Reset timers to adapt new values immediately if idle
        if (STATE.timer.status === 'idle') {
          resetTimerState();
        }
        
        saveStateToStorage();
      }
    });
  });
  
  // Auto-start toggles
  document.getElementById('set-autostart-breaks').addEventListener('change', (e) => {
    STATE.timer.autoStartBreaks = e.target.checked;
    saveStateToStorage();
  });
  document.getElementById('set-autostart-work').addEventListener('change', (e) => {
    STATE.timer.autoStartWork = e.target.checked;
    saveStateToStorage();
  });
  
  // Audio volume slider
  const volumeSlider = document.getElementById('set-audio-volume');
  volumeSlider.addEventListener('input', (e) => {
    const val = parseInt(e.target.value);
    STATE.audio.volume = val;
    document.getElementById('volume-percentage-text').textContent = `${val}%`;
    saveStateToStorage();
  });
  
  document.getElementById('btn-mute-toggle').addEventListener('click', () => {
    STATE.audio.muted = !STATE.audio.muted;
    updateMuteIconUI();
    saveStateToStorage();
  });
  
  document.getElementById('set-alarm-tone').addEventListener('change', (e) => {
    STATE.audio.selectedAlarm = e.target.value;
    saveStateToStorage();
  });
  
  document.getElementById('btn-preview-audio').addEventListener('click', () => {
    playAlarmSound();
  });
  
  // Alert checkboxes
  document.getElementById('set-alert-flash').addEventListener('change', (e) => {
    STATE.audio.screenFlash = e.target.checked;
    saveStateToStorage();
  });
  document.getElementById('set-alert-vibrate').addEventListener('change', (e) => {
    STATE.audio.vibrate = e.target.checked;
    saveStateToStorage();
  });
  
  document.getElementById('set-alert-notifications').addEventListener('change', requestNotificationPermissionsOnToggle);
  
  // Data Portability Buttons
  document.getElementById('btn-export-data').addEventListener('click', exportDataToJson);
  document.getElementById('btn-import-trigger').addEventListener('click', () => {
    document.getElementById('file-import-input').click();
  });
  document.getElementById('file-import-input').addEventListener('change', importDataFromJson);
  document.getElementById('btn-reset-trigger').addEventListener('click', resetApplicationData);
  
  // Onboarding slider navigation
  document.getElementById('btn-onboard-next').addEventListener('click', () => {
    if (onboardStep < 4) {
      onboardStep++;
      showOnboardingStep(onboardStep);
    } else {
      finishOnboarding();
    }
  });
  document.getElementById('btn-onboard-skip').addEventListener('click', finishOnboarding);
  
  // Swipe Gestures for tab swipe (mobile UX)
  let touchStartX = 0;
  let touchEndX = 0;
  
  const contentContainer = document.querySelector('.app-content-container');
  contentContainer.addEventListener('touchstart', (e) => {
    touchStartX = e.changedTouches[0].screenX;
  }, { passive: true });
  
  contentContainer.addEventListener('touchend', (e) => {
    touchEndX = e.changedTouches[0].screenX;
    handleSwipeGesture();
  }, { passive: true });
  
  function handleSwipeGesture() {
    const swipeThreshold = 100;
    const tabList = ['tab-timer', 'tab-tasks', 'tab-stats', 'tab-settings'];
    const activeTab = document.querySelector('.tab-pane.active').id;
    const currentIdx = tabList.indexOf(activeTab);
    
    if (touchStartX - touchEndX > swipeThreshold) {
      // Swiped Left -> Next Tab
      if (currentIdx < tabList.length - 1) {
        switchTab(tabList[currentIdx + 1]);
      }
    } else if (touchEndX - touchStartX > swipeThreshold) {
      // Swiped Right -> Previous Tab
      if (currentIdx > 0) {
        switchTab(tabList[currentIdx - 1]);
      }
    }
  }
}

// -------------------------------------------------------------
// DATE HELPER UTILITIES
// -------------------------------------------------------------
function getTodayDateString() {
  const d = new Date();
  return d.toISOString().split('T')[0];
}

function getYesterdayDateString() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return d.toISOString().split('T')[0];
}

function isToday(timestamp) {
  const dateStr = new Date(timestamp).toISOString().split('T')[0];
  return dateStr === getTodayDateString();
}

function isSameDay(d1, d2) {
  return d1.getFullYear() === d2.getFullYear() &&
         d1.getMonth() === d2.getMonth() &&
         d1.getDate() === d2.getDate();
}

function formatHumanDate(dateStr) {
  if (!dateStr) return '';
  const [year, month, day] = dateStr.split('-');
  const date = new Date(year, month - 1, day);
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function formatHumanTime(timestamp) {
  const date = new Date(timestamp);
  return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

// -------------------------------------------------------------
// APP INITIAL LOADING & BOOTSTRAP
// -------------------------------------------------------------
document.addEventListener('DOMContentLoaded', () => {
  // Load saved configurations
  loadStateFromStorage();
  
  // Draw customizations
  applyVisualCustomizations();
  renderAccentSelectorPalette();
  
  // Register elements events
  registerEventListeners();
  syncSettingsValuesToInputs();
  
  // Check active state
  recalculateStreakOnLoad();
  updatePhasePillUI();
  updateTimerDisplay();
  updateTimerLinkedTaskText();
  
  // Set onboarding tutorial
  checkOnboardingNecessity();
});

// Register Service Worker for Offline Support
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js')
      .then(reg => console.log('ServiceWorker registration successful: ', reg.scope))
      .catch(err => console.error('ServiceWorker registration failed: ', err));
  });
}

