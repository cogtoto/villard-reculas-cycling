// Structured workouts with ERG mode control
// All workouts are <= 35 minutes, based on user's FTP

/**
 * Workout interval types:
 * - warmup: gradual increase
 * - work: main effort intervals
 * - recovery: active recovery between efforts
 * - cooldown: gradual decrease
 * - ramp: FTP test ramp (increases every minute)
 */

// FTP Ramp Test: 3 min warmup 60-100W, ramp +20W/min starting ~50% FTP until failure
export function createFTPRampTest(userFTP) {
  const startWatts = Math.max(100, Math.round(userFTP * 0.5));
  const intervals = [];
  
  // Warmup: 3 minutes gradual 60W to 100W
  intervals.push({
    type: 'warmup',
    duration: 180, // 3 min
    targetStart: 60,
    targetEnd: 100,
    name: 'Warm-up'
  });
  
  // Ramp: +20W every minute up to 30 minutes max (capped at 35 min total)
  const maxRampMinutes = 30;
  for (let i = 0; i < maxRampMinutes; i++) {
    const watts = startWatts + (i * 20);
    intervals.push({
      type: 'ramp',
      duration: 60,
      target: watts,
      name: `Ramp ${watts}W`
    });
  }
  
  return {
    id: 'ftp-ramp-test',
    name: 'FTP Ramp Test',
    description: 'Ramp test to estimate FTP. Ride until failure.',
    totalDuration: intervals.reduce((sum, i) => sum + i.duration, 0),
    intervals,
    isTest: true
  };
}

// Sweet Spot: 3x7 min at 88-93% FTP with 3 min recovery
export function createSweetSpotWorkout(userFTP) {
  const intervals = [];
  const sweetSpotLow = Math.round(userFTP * 0.88);
  const sweetSpotHigh = Math.round(userFTP * 0.93);
  const recovery = Math.round(userFTP * 0.55);
  
  // Warmup: 3 minutes 60W to 100W
  intervals.push({
    type: 'warmup',
    duration: 180,
    targetStart: 60,
    targetEnd: 100,
    name: 'Warm-up'
  });
  
  // 3 sweet spot intervals
  for (let i = 0; i < 3; i++) {
    intervals.push({
      type: 'work',
      duration: 420, // 7 min
      target: sweetSpotLow + Math.round((sweetSpotHigh - sweetSpotLow) / 2),
      targetRange: [sweetSpotLow, sweetSpotHigh],
      name: `Sweet Spot ${i + 1}/3`
    });
    
    if (i < 2) { // Recovery between intervals (not after last)
      intervals.push({
        type: 'recovery',
        duration: 180, // 3 min
        target: recovery,
        name: 'Recovery'
      });
    }
  }
  
  // Cooldown: 5 minutes
  intervals.push({
    type: 'cooldown',
    duration: 300,
    targetStart: recovery,
    targetEnd: recovery * 0.5,
    name: 'Cool-down'
  });
  
  return {
    id: 'sweet-spot',
    name: 'Sweet Spot',
    description: '3×7 min at 88-93% FTP with active recovery',
    totalDuration: intervals.reduce((sum, i) => sum + i.duration, 0),
    intervals,
    isTest: false
  };
}

// Explosiveness / Power: short bursts at 150-200% FTP
export function createExplosiveWorkout(userFTP) {
  const intervals = [];
  const burstLow = Math.round(userFTP * 1.5);
  const burstHigh = Math.round(userFTP * 2.0);
  const activeRecovery = Math.round(userFTP * 0.55);
  const vo2Power = Math.round(userFTP * 1.2);
  
  // Warmup: 3 minutes 60W to 100W
  intervals.push({
    type: 'warmup',
    duration: 180,
    targetStart: 60,
    targetEnd: 100,
    name: 'Warm-up'
  });
  
  // 10 explosive bursts: 20s sprint + 40s active recovery
  const numBursts = 10;
  for (let i = 0; i < numBursts; i++) {
    // Ramp-in for sprint (5s gradual increase to help ERG lag)
    intervals.push({
      type: 'work',
      duration: 5,
      targetStart: vo2Power,
      targetEnd: burstLow + Math.round((burstHigh - burstLow) / 2),
      name: `Sprint ${i + 1}/10 ramp`,
      rampIn: true
    });
    
    // Sprint
    intervals.push({
      type: 'work',
      duration: 15, // 15s at target (5s ramp + 15s = 20s total)
      target: burstLow + Math.round((burstHigh - burstLow) / 2),
      targetRange: [burstLow, burstHigh],
      name: `Sprint ${i + 1}/10`
    });
    
    // Active recovery at 120% for 30s
    intervals.push({
      type: 'recovery',
      duration: 30,
      target: vo2Power,
      name: 'Active recovery'
    });
  }
  
  // Cooldown: 7 minutes
  intervals.push({
    type: 'cooldown',
    duration: 420,
    targetStart: activeRecovery,
    targetEnd: activeRecovery * 0.5,
    name: 'Cool-down'
  });
  
  return {
    id: 'explosive-power',
    name: 'Explosiveness / Power',
    description: '10×20s sprints at 150-200% FTP with active recovery',
    totalDuration: intervals.reduce((sum, i) => sum + i.duration, 0),
    intervals,
    isTest: false
  };
}

// Get current interval and target power at a given elapsed time
export function getCurrentInterval(workout, elapsedSeconds) {
  let accumulated = 0;
  for (let i = 0; i < workout.intervals.length; i++) {
    const interval = workout.intervals[i];
    if (elapsedSeconds < accumulated + interval.duration) {
      const intervalElapsed = elapsedSeconds - accumulated;
      const intervalRemaining = interval.duration - intervalElapsed;
      
      // Calculate current target (handle ramps)
      let currentTarget;
      if (interval.targetStart !== undefined && interval.targetEnd !== undefined) {
        // Ramping interval
        const progress = intervalElapsed / interval.duration;
        currentTarget = interval.targetStart + (interval.targetEnd - interval.targetStart) * progress;
      } else {
        currentTarget = interval.target;
      }
      
      // Next interval preview
      const nextInterval = i < workout.intervals.length - 1 ? workout.intervals[i + 1] : null;
      
      return {
        index: i,
        interval,
        intervalElapsed,
        intervalRemaining,
        currentTarget: Math.round(currentTarget),
        nextInterval,
        totalRemaining: workout.totalDuration - elapsedSeconds
      };
    }
    accumulated += interval.duration;
  }
  
  // Workout complete
  return null;
}

// Detect potential failure for FTP ramp test (low power)
// Returns { shouldPrompt: boolean, reason: string }
// Does NOT auto-stop - only suggests user confirmation
export function detectRampTestFailure(workout, recentPowerSamples, recentCadenceSamples, elapsedSeconds) {
  if (!workout.isTest) return { shouldPrompt: false };
  
  const current = getCurrentInterval(workout, elapsedSeconds);
  if (!current || current.interval.type !== 'ramp') {
    return { shouldPrompt: false }; // Only check during ramp intervals
  }
  
  // Check for very low power (< 20W) sustained for 5+ seconds
  // This indicates the rider has likely stopped pedaling or given up
  if (recentPowerSamples.length >= 5) {
    const last5 = recentPowerSamples.slice(-5);
    const avgPower = last5.reduce((sum, p) => sum + p, 0) / last5.length;
    if (avgPower < 20) {
      return { shouldPrompt: true, reason: 'Power dropped near zero' };
    }
  }
  
  return { shouldPrompt: false };
}

// Best average power over any complete 60-second window.
// `samples` is about one actual-power reading per second, covering the whole test.
function bestMinuteAverage(samples) {
  if (!samples || samples.length < 60) return null;

  let bestMinute = 0;
  for (let i = 0; i <= samples.length - 60; i++) {
    let sum = 0;
    for (let j = 0; j < 60; j++) sum += samples[i + j] || 0;
    bestMinute = Math.max(bestMinute, sum / 60);
  }

  return bestMinute;
}

export function calculateBestMinutePower(samples) {
  const bestMinute = bestMinuteAverage(samples);
  return bestMinute == null ? null : Math.round(bestMinute);
}

// Estimated FTP: 75% of the best true minute. Null if no complete minute exists.
export function calculateEstimatedFTP(samples) {
  const bestMinute = bestMinuteAverage(samples);
  if (bestMinute == null) return null;
  return Math.round(bestMinute * 0.75);
}

// Zwift-style power zones. maxPct is an exclusive upper bound (% of FTP).
// Z1 <60%, Z2 60–75%, Z3 76–89%, Z4 90–104%, Z5 105–118%, Z6 >=119%.
export const POWER_ZONES = [
  { z: 'Z1', name: 'Recovery',  maxPct: 60,  color: '#7f7f7f', fg: '#fff' },
  { z: 'Z2', name: 'Endurance', maxPct: 76,  color: '#338cff', fg: '#fff' },
  { z: 'Z3', name: 'Tempo',     maxPct: 90,  color: '#59bf59', fg: '#fff' },
  { z: 'Z4', name: 'Threshold', maxPct: 105, color: '#ffcc3f', fg: '#111' },
  { z: 'Z5', name: 'VO2max',    maxPct: 119, color: '#ff6639', fg: '#fff' },
  { z: 'Z6', name: 'Anaerobic', maxPct: Infinity, color: '#ff330c', fg: '#fff' }
];

export function getPowerZone(pctFtp) {
  const pct = Number(pctFtp);
  return POWER_ZONES.find(z => pct < z.maxPct) || POWER_ZONES[POWER_ZONES.length - 1];
}

export function getPowerZoneFromWatts(watts, userFTP) {
  const ftp = Number(userFTP) || 0;
  const pct = ftp > 0 ? (Number(watts) / ftp) * 100 : 0;
  return { pct, ...getPowerZone(pct) };
}

// Zones actually used by a workout, in Z1–Z6 order (for the compact legend).
export function getWorkoutLegendZones(workout, userFTP) {
  const present = new Set();
  for (const interval of workout.intervals) {
    if (interval.targetStart !== undefined && interval.targetEnd !== undefined) {
      present.add(getPowerZoneFromWatts(interval.targetStart, userFTP).z);
      present.add(getPowerZoneFromWatts(interval.targetEnd, userFTP).z);
      present.add(getPowerZoneFromWatts((interval.targetStart + interval.targetEnd) / 2, userFTP).z);
    } else if (interval.target !== undefined) {
      present.add(getPowerZoneFromWatts(interval.target, userFTP).z);
    }
  }
  return POWER_ZONES.filter(z => present.has(z.z));
}

// Generate workout profile for visualization (bar chart).
// Ramps (targetStart/targetEnd) are coloured by average power, with start/end
// colours so the bar can draw a gradient.
export function getWorkoutProfile(workout, userFTP) {
  return workout.intervals.map(interval => {
    const hasRange = interval.targetStart !== undefined && interval.targetEnd !== undefined;
    const avgTarget = interval.target !== undefined
      ? interval.target
      : (interval.targetStart + interval.targetEnd) / 2;
    const zone = getPowerZoneFromWatts(avgTarget, userFTP);
    const row = {
      duration: interval.duration,
      target: Math.round(avgTarget),
      type: interval.type,
      name: interval.name,
      zone: zone.z,
      color: zone.color
    };
    if (hasRange) {
      row.startColor = getPowerZoneFromWatts(interval.targetStart, userFTP).color;
      row.endColor = getPowerZoneFromWatts(interval.targetEnd, userFTP).color;
    }
    return row;
  });
}

// Varied Threshold: Coached 35-minute session with threshold, cadence work, and VO2
export function createVariedThresholdWorkout(userFTP) {
  const intervals = [];
  
  // Segment 1: Warm-up (3:00 total)
  intervals.push({
    type: 'warmup',
    duration: 90, // 1:30
    target: 95,
    cadence: 85,
    name: 'Warm-up',
    coachingMessage: "Wake up the legs. Zone 2 = endurance: you can talk easily, this is where your aerobic engine is built."
  });
  intervals.push({
    type: 'warmup',
    duration: 90, // 1:30
    target: 120,
    cadence: 85,
    name: 'Warm-up',
    coachingMessage: null // No message for 2nd warmup
  });
  
  // Segment 2: Cadence work (3:00 total)
  for (let i = 0; i < 3; i++) {
    intervals.push({
      type: 'work',
      duration: 30,
      target: 110,
      cadence: 100,
      name: `Cadence ${i + 1}/3 - fast`,
      coachingMessage: i === 0 ? "Spin the legs fast without forcing: it will help you hold 75-80 rpm on Villard-Reculas." : null
    });
    intervals.push({
      type: 'work',
      duration: 30,
      target: 95,
      cadence: 85,
      name: `Cadence ${i + 1}/3 - recovery`,
      coachingMessage: null
    });
  }
  
  // Segment 3: Threshold intervals (21:30 total)
  for (let i = 0; i < 4; i++) {
    intervals.push({
      type: 'work',
      duration: 240, // 4:00
      target: 158,
      cadence: 82,
      name: `Threshold ${i + 1}/4`,
      coachingMessage: i < 3 
        ? "You're at threshold, zone 4: the power you could hold about an hour all-out. Only a few words now, that's normal. Stay steady. Every rep raises your FTP."
        : "Last one! Your 162 W for 20 min on Villard-Reculas proves you're improving."
    });
    
    // Recovery after each threshold
    const isLastRecovery = (i === 3);
    intervals.push({
      type: 'recovery',
      duration: isLastRecovery ? 90 : 80, // Last recovery is 1:30, others 1:20
      target: 100,
      cadence: 85,
      name: 'Recovery',
      coachingMessage: "Well done! Breathe, relax your shoulders."
    });
  }
  
  // Segment 4: VO2 max intervals (4:30 total)
  for (let i = 0; i < 3; i++) {
    intervals.push({
      type: 'work',
      duration: 45,
      target: 175,
      cadence: 85,
      name: `VO2 ${i + 1}/3`,
      coachingMessage: i === 0 ? "Zone 5, VO2 max: breathing hard, but short. This is what helps you surge on climbs. Stay seated, your hamstring will thank you." : null
    });
    intervals.push({
      type: 'recovery',
      duration: 45,
      target: 95,
      cadence: 85,
      name: 'VO2 recovery',
      coachingMessage: null
    });
  }
  
  // Segment 5: Cool-down (3:00 total)
  intervals.push({
    type: 'cooldown',
    duration: 180, // 3:00
    targetStart: 110,
    targetEnd: 80,
    name: 'Cool-down',
    coachingMessage: "Back to zone 1, your heart rate comes down. Great session, 16 minutes at threshold!"
  });
  
  return {
    id: 'varied-threshold',
    name: 'Varied Threshold 35\' - Coached',
    description: 'Threshold, cadence work, and VO2 with coaching',
    totalDuration: intervals.reduce((sum, i) => sum + i.duration, 0),
    intervals,
    isTest: false
  };
}

// Format time as MM:SS
export function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}
