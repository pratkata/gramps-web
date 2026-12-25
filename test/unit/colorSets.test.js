import {describe, it, expect} from 'vitest'
import {create} from 'd3-selection'
import {
  getColorSetLegend,
  getPersonBadges,
  getPersonProblemInfo,
  isHoldRelation,
  resolvePersonColor,
} from '../../src/charts/colorSets.js'
import {chartPalette} from '../../src/charts/palette.js'
import {appendPersonCard} from '../../src/charts/personCard.js'
import {TreeChart} from '../../src/charts/TreeChart.js'
import {FamilyGraph} from '../../src/charts/model/FamilyGraph.js'
import {layoutAncestors} from '../../src/charts/layout/treeLayout.js'

const samplePeople = [
  {
    handle: 'h1',
    gramps_id: 'P1',
    profile: {
      gramps_id: 'P1',
      name_given: 'Alex',
      name_surname: 'Alpha',
      sex: 'M',
    },
    attribute_list: [
      {type: 'ColorSet:line', value: 'Branch A'},
      {type: 'ColorSet:gps_status', value: 'Supported'},
      {type: 'ColorSet:project', value: 'Citizenship Chain'},
      {type: 'ColorSet:problems', value: 'Clean'},
      {type: 'ProblemCount', value: '0'},
    ],
  },
  {
    handle: 'h2',
    gramps_id: 'P2',
    profile: {
      gramps_id: 'P2',
      name_given: 'Blair',
      name_surname: 'Beta',
      sex: 'F',
    },
    attribute_list: [
      {type: 'ColorSet:line', value: 'Branch B'},
      {type: 'ColorSet:gps_status', value: 'Hypothesis'},
      {type: 'ColorSet:project', value: 'Evidentiary Hold'},
      {type: 'ColorSet:problems', value: 'Date Anomaly'},
      {type: 'ProblemCount', value: '2'},
      {type: 'ProblemSummary', value: 'Death before birth; Missing source'},
    ],
  },
  {
    handle: 'h3',
    gramps_id: 'P3',
    private: true,
    profile: {
      gramps_id: 'P3',
      name_given: 'Living',
      name_surname: '(P3)',
      sex: 'U',
    },
    attribute_list: [
      {type: 'ColorSet:problems', value: 'Date Anomaly'},
      {type: 'ProblemCount', value: '5'},
    ],
  },
]

describe('colorSets', () => {
  it('resolves sex by default and fixed colors for GPS/project/problems', () => {
    expect(resolvePersonColor(samplePeople[0], 'sex', chartPalette).color).toBe(
      chartPalette.sex.M
    )
    expect(
      resolvePersonColor(samplePeople[0], 'gps_status', chartPalette).color
    ).toBe('#1baf7a')
    expect(
      resolvePersonColor(samplePeople[1], 'gps_status', chartPalette).color
    ).toBe('#eb6834')
    expect(
      resolvePersonColor(samplePeople[1], 'problems', chartPalette).color
    ).toBe('#c62828')
    expect(
      resolvePersonColor(samplePeople[0], 'project', chartPalette).color
    ).toBe('#6250d6')
  })

  it('builds legends in semantic order with counts', () => {
    const legend = getColorSetLegend('gps_status', samplePeople, chartPalette)
    expect(legend.map(e => [e.label, e.count])).toEqual([
      ['Supported', 1],
      ['Hypothesis', 1],
      ['Unclassified', 1],
    ])
  })

  it('suppresses problem info and badges on private living individuals', () => {
    expect(getPersonProblemInfo(samplePeople[2], chartPalette).count).toBe(0)
    expect(getPersonBadges(samplePeople[2], chartPalette)).toEqual([])
    expect(getPersonBadges(samplePeople[1], chartPalette)[0].label).toBe('!')
    expect(getPersonBadges(samplePeople[0], chartPalette)[0].label).toBe('C')
  })

  it('identifies evidentiary-hold link relations', () => {
    expect(isHoldRelation('Unproven')).toBe(true)
    expect(isHoldRelation('Doubtful')).toBe(true)
    expect(isHoldRelation('Candidate')).toBe(true)
    expect(isHoldRelation('Birth')).toBe(false)
    expect(isHoldRelation('Adopted')).toBe(false)
  })
})

describe('personCard and TreeChart RootsMagic extensions', () => {
  it('colors card stripes using colorSet and renders compact badges', () => {
    const svg = create('svg')
    const nodes = svg
      .selectAll('g')
      .data(samplePeople.slice(0, 2).map(person => ({person})))
      .join('g')
    appendPersonCard(nodes, {
      profile: d => d.person.profile,
      person: d => d.person,
      colorSet: 'gps_status',
      palette: chartPalette,
    })
    const stripes = svg.selectAll('.card-color-stripe').nodes()
    expect(stripes[0].getAttribute('fill')).toBe('#1baf7a')
    expect(stripes[1].getAttribute('fill')).toBe('#eb6834')
    expect(svg.selectAll('.card-badge').nodes().length).toBe(2)
  })

  it('styles evidentiary-hold links in amber dashed stroke in TreeChart', () => {
    const fam = {
      handle: 'f1',
      father_handle: 'h2',
      mother_handle: '',
      child_ref_list: [{ref: 'h1', frel: 'Unproven', mrel: 'Birth'}],
    }
    const graph = new FamilyGraph([
      {
        ...samplePeople[0],
        extended: {primary_parent_family: fam, families: []},
      },
      {
        ...samplePeople[1],
        extended: {primary_parent_family: {}, families: [fam]},
      },
    ])
    const chart = new TreeChart()
    chart.update(layoutAncestors(graph, 'h1', {depth: 2}), {
      bboxWidth: 800,
      bboxHeight: 600,
      colorSet: 'gps_status',
    })
    const link = chart.node.querySelector('.link')
    expect(link.getAttribute('stroke')).toBe(chartPalette.holdLink)
    expect(link.getAttribute('stroke-dasharray')).toBe('6 4')
    expect(link.getAttribute('data-hold')).toBe('true')
  })
})
