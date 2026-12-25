import {categoricalColors, categoricalOther, chartPalette} from './palette.js'

export const DEFAULT_COLOR_SET = 'sex'

export const HOLD_RELATIONS = new Set([
  'Doubtful',
  'Unproven',
  'Candidate',
  'Disputed',
  'Hypothesis',
])

// Built-in RootsMagic-inspired color-code sets derived from standard Gramps
// attributes (`ColorSet:<id>`) with zero hardcoded tree-specific names.
export const COLOR_SETS = [
  {id: 'sex', label: 'Sex (Default)', attr: null, mode: 'sex'},
  {
    id: 'line',
    label: 'Ancestral Lines',
    attr: 'ColorSet:line',
    mode: 'category',
  },
  {
    id: 'gps_status',
    label: 'GPS Proof Status',
    attr: 'ColorSet:gps_status',
    mode: 'mapped',
  },
  {
    id: 'project',
    label: 'Special Projects',
    attr: 'ColorSet:project',
    mode: 'mapped',
  },
  {
    id: 'region',
    label: 'Origin Region',
    attr: 'ColorSet:region',
    mode: 'category',
  },
  {
    id: 'problems',
    label: 'Problem Alerts',
    attr: 'ColorSet:problems',
    mode: 'mapped',
  },
]

const FIXED_VALUE_COLORS = {
  gps_status: {
    Proved: '#1b5e20',
    Supported: '#1baf7a',
    'Family Lead': '#eda100',
    Hypothesis: '#eb6834',
    Unknown: '#9e9e9e',
  },
  project: {
    'Citizenship Chain': '#6250d6',
    'Mayflower Passenger': '#c62828',
    'Mayflower Line': '#e87ba4',
    'Evidentiary Hold': '#d97706',
    'Unverified AI Draft': '#eda100',
    Standard: '#b0bec5',
  },
  problems: {
    'Date Anomaly': '#c62828',
    'Evidentiary Hold': '#d97706',
    'Unverified AI Draft': '#eda100',
    'Missing Vitals': '#2a78d6',
    'Lead Only': '#90a4ae',
    Clean: '#1baf7a',
  },
}

const FIXED_VALUE_ORDER = {
  gps_status: ['Proved', 'Supported', 'Family Lead', 'Hypothesis', 'Unknown'],
  project: [
    'Citizenship Chain',
    'Mayflower Passenger',
    'Mayflower Line',
    'Evidentiary Hold',
    'Unverified AI Draft',
    'Standard',
  ],
  problems: [
    'Date Anomaly',
    'Evidentiary Hold',
    'Unverified AI Draft',
    'Missing Vitals',
    'Lead Only',
    'Clean',
  ],
}

export function getColorSetMeta(colorSetId) {
  return COLOR_SETS.find(cs => cs.id === colorSetId) ?? COLOR_SETS[0]
}

export function getAttribute(person, type) {
  if (!person || !Array.isArray(person.attribute_list)) {
    return ''
  }
  const hit = person.attribute_list.find(attr => attr?.type === type)
  return hit?.value ?? ''
}

export function isHoldRelation(relation) {
  return typeof relation === 'string' && HOLD_RELATIONS.has(relation)
}

function stableHashIndex(value, modulo) {
  let hash = 0
  const str = String(value || '')
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) % 2147483647
  }
  return Math.abs(hash) % modulo
}

function categoryColor(colorSetId, value, fallbackColor) {
  if (!value || value === 'Unknown') {
    return fallbackColor
  }
  if (colorSetId === 'line') {
    if (value === 'Collateral') {
      return categoricalOther
    }
    if (value === 'Root & Parents') {
      return '#546e7a'
    }
  }
  const fixed = FIXED_VALUE_COLORS[colorSetId]
  if (fixed && value in fixed) {
    return fixed[value]
  }
  return categoricalColors[stableHashIndex(value, categoricalColors.length)]
}

export function resolvePersonColor(
  person,
  colorSetId = DEFAULT_COLOR_SET,
  palette = chartPalette
) {
  const meta = getColorSetMeta(colorSetId)
  if (meta.id === 'sex') {
    const sex = person?.profile?.sex ?? 'U'
    return {
      color: palette.sex[sex] ?? palette.sex.U,
      label: sex,
    }
  }
  const value = getAttribute(person, meta.attr)
  if (!value) {
    return {color: palette.fanNoValue, label: 'Unclassified'}
  }
  return {
    color: categoryColor(meta.id, value, palette.fanNoValue),
    label: value,
  }
}

export function getColorSetLegend(
  colorSetId = DEFAULT_COLOR_SET,
  people = [],
  palette = chartPalette
) {
  const meta = getColorSetMeta(colorSetId)
  if (meta.id === 'sex') {
    return []
  }
  const counts = new Map()
  for (const person of people) {
    if (!person?.profile) {
      // eslint-disable-next-line no-continue
      continue
    }
    const {label, color} = resolvePersonColor(person, meta.id, palette)
    const entry = counts.get(label) ?? {label, color, count: 0}
    entry.count += 1
    counts.set(label, entry)
  }
  const order = FIXED_VALUE_ORDER[meta.id]
  return [...counts.values()].sort((a, b) => {
    if (order) {
      const ia = order.indexOf(a.label)
      const ib = order.indexOf(b.label)
      if (ia !== -1 || ib !== -1) {
        return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib)
      }
    }
    return b.count - a.count || a.label.localeCompare(b.label)
  })
}

export function getPersonProblemInfo(person, palette = chartPalette) {
  if (!person || person.private) {
    return {count: 0, severity: 'Clean', summary: '', color: null}
  }
  const rawCount = parseInt(getAttribute(person, 'ProblemCount') || '0', 10)
  const count = Number.isNaN(rawCount) ? 0 : rawCount
  const severity = getAttribute(person, 'ColorSet:problems') || 'Clean'
  const summary = getAttribute(person, 'ProblemSummary') || ''
  let color = null
  if (severity === 'Date Anomaly') {
    color = palette.problemError ?? '#c62828'
  } else if (severity === 'Evidentiary Hold') {
    color = palette.problemWarning ?? '#d97706'
  } else if (severity === 'Unverified AI Draft') {
    color = '#eda100'
  }
  return {count, severity, summary, color}
}

export function getPersonBadges(person, palette = chartPalette) {
  if (!person || person.private || !Array.isArray(person.attribute_list)) {
    return []
  }
  const badges = []
  const problem = getPersonProblemInfo(person, palette)
  if (problem.color) {
    badges.push({
      kind: 'problem',
      color: problem.color,
      label:
        problem.severity === 'Date Anomaly'
          ? '!'
          : problem.severity === 'Evidentiary Hold'
          ? '?'
          : 'AI',
      title: problem.summary || problem.severity,
    })
  }
  const project = getAttribute(person, 'ColorSet:project')
  if (project === 'Citizenship Chain') {
    badges.push({
      kind: 'project',
      color: '#6250d6',
      label: 'C',
      title: project,
    })
  } else if (project === 'Mayflower Passenger') {
    badges.push({
      kind: 'project',
      color: '#c62828',
      label: 'M',
      title: project,
    })
  } else if (project === 'Mayflower Line') {
    badges.push({
      kind: 'project',
      color: '#e87ba4',
      label: 'M',
      title: project,
    })
  }
  return badges.slice(0, 2)
}
