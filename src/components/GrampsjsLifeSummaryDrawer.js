import {LitElement, css, html, nothing} from 'lit'
import {
  mdiAlertCircleOutline,
  mdiArrowDown,
  mdiArrowUp,
  mdiClose,
  mdiCogOutline,
} from '@mdi/js'

import '@material/web/checkbox/checkbox.js'
import '@material/web/iconbutton/icon-button.js'
import {GrampsjsAppStateMixin} from '../mixins/GrampsjsAppStateMixin.js'
import {isHoldRelation} from '../charts/colorSets.js'
import {fireEvent} from '../util.js'
import './GrampsjsIcon.js'

export const DEFAULT_LIFE_SUMMARY_PANELS = [
  {id: 'problems', label: 'Problem Alerts & Holds', visible: true},
  {id: 'vitals', label: 'Events & Source Quality', visible: true},
  {id: 'family', label: 'Family Relationships', visible: true},
  {id: 'associations', label: 'Associations (FAN Club)', visible: true},
  {id: 'research', label: 'Research Notes & IDs', visible: true},
]

function normalizePanels(saved) {
  const byId = new Map(DEFAULT_LIFE_SUMMARY_PANELS.map(p => [p.id, {...p}]))
  if (!Array.isArray(saved) || saved.length === 0) {
    return DEFAULT_LIFE_SUMMARY_PANELS.map(p => ({...p}))
  }
  const result = []
  const seen = new Set()
  for (const item of saved) {
    const def = byId.get(item?.id)
    if (def && !seen.has(def.id)) {
      seen.add(def.id)
      result.push({
        ...def,
        visible: typeof item.visible === 'boolean' ? item.visible : def.visible,
      })
    }
  }
  for (const def of DEFAULT_LIFE_SUMMARY_PANELS) {
    if (!seen.has(def.id)) {
      result.push({...def})
    }
  }
  return result
}

function fallbackSummaryFromPerson(person) {
  if (!person) {
    return null
  }
  const profile = person.profile ?? {}
  const name = [profile.name_given, profile.name_surname]
    .filter(Boolean)
    .join(' ')
  const events = (person.extended?.events ?? []).map(ev => ({
    type: ev.type ?? '',
    date: ev.profile?.date ?? ev.date?.text ?? '',
    place: ev.profile?.place ?? '',
    description: ev.description ?? '',
    citation_count: ev.citation_list?.length ?? 0,
    source_quality: '',
    read_status: '',
  }))
  const attrs = Object.fromEntries(
    (person.attribute_list ?? []).map(a => [a.type, a.value])
  )
  return {
    gramps_id: person.gramps_id,
    name: name || person.gramps_id,
    sex: profile.sex ?? 'U',
    private: Boolean(person.private),
    birth: profile.birth?.date ?? '',
    death: profile.death?.date ?? '',
    gps_status: attrs['GPS Status'] ?? '',
    evidence_tier: attrs['Evidence Tier'] ?? '',
    source_count: Number(
      attrs['Source Count'] ?? person.citation_list?.length ?? 0
    ),
    color_sets: {},
    summary: '',
    problems: attrs.ProblemSummary
      ? attrs.ProblemSummary.split(';')
          .map(s => s.trim())
          .filter(Boolean)
          .map(message => ({severity: 'warning', code: 'alert', message}))
      : [],
    events,
    family: {parents: [], siblings: [], spouses: [], children: []},
    associations: [],
    open_questions: [],
    vault_path: '',
    drive_ids: [],
    external_ids: Object.fromEntries(
      [
        ['AMTID', attrs._AMTID],
        ['FSFTID', attrs._FSFTID],
      ].filter(([, v]) => Boolean(v))
    ),
  }
}

export class GrampsjsLifeSummaryDrawer extends GrampsjsAppStateMixin(
  LitElement
) {
  static get styles() {
    return css`
      :host {
        display: block;
      }

      .drawer {
        position: fixed;
        top: var(--grampsjs-app-bar-height, 64px);
        right: 0;
        bottom: 0;
        width: min(400px, 92vw);
        background: var(--md-sys-color-surface);
        color: var(--md-sys-color-on-surface);
        border-left: 1px solid var(--md-sys-color-outline-variant);
        box-shadow: -4px 0 20px rgba(0, 0, 0, 0.12);
        z-index: 30;
        display: flex;
        flex-direction: column;
        transform: translateX(100%);
        transition: transform 0.2s ease;
        pointer-events: none;
      }

      .drawer.open {
        transform: translateX(0);
        pointer-events: auto;
      }

      .header {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 8px;
        padding: 14px 12px 10px 16px;
        border-bottom: 1px solid var(--md-sys-color-outline-variant);
      }

      .title-block {
        min-width: 0;
      }

      .name {
        font-size: 16px;
        font-weight: 600;
        line-height: 1.3;
      }

      .meta-line {
        font-size: 12px;
        color: var(--grampsjs-text-secondary-color);
        margin-top: 2px;
      }

      .header-actions {
        display: flex;
        flex: none;
      }

      .body {
        flex: 1;
        overflow-y: auto;
        padding: 12px 16px 24px;
      }

      .chip-row {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin-bottom: 10px;
      }

      .pill {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 2px 8px;
        border-radius: 999px;
        font-size: 11px;
        font-weight: 500;
        background: var(--md-sys-color-surface-container-high);
        color: var(--md-sys-color-on-surface);
      }

      .pill.hold {
        background: #fef3c7;
        color: #92400e;
      }

      .pill.error {
        background: #fee2e2;
        color: #991b1b;
      }

      .pill.ok {
        background: #d1fae5;
        color: #065f46;
      }

      .summary-text {
        font-size: 12.5px;
        line-height: 1.45;
        color: var(--grampsjs-text-secondary-color);
        margin: 0 0 12px;
      }

      .panel-config {
        padding: 10px;
        margin-bottom: 12px;
        border-radius: 10px;
        background: var(--md-sys-color-surface-container-low);
        border: 1px solid var(--md-sys-color-outline-variant);
      }

      .config-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        font-size: 13px;
        padding: 2px 0;
      }

      .config-label {
        display: flex;
        align-items: center;
        gap: 8px;
      }

      .config-arrows {
        display: flex;
        gap: 2px;
      }

      section.card {
        margin-bottom: 12px;
        padding: 10px 12px;
        border-radius: 10px;
        background: var(--md-sys-color-surface-container-low);
      }

      section.card h3 {
        margin: 0 0 8px;
        font-size: 12px;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        color: var(--grampsjs-text-secondary-color);
      }

      .item-list {
        display: flex;
        flex-direction: column;
        gap: 6px;
        margin: 0;
        padding: 0;
        list-style: none;
      }

      .item-row {
        font-size: 12.5px;
        line-height: 1.35;
      }

      .item-sub {
        font-size: 11px;
        color: var(--grampsjs-text-secondary-color);
      }

      .family-group-label {
        font-size: 11px;
        font-weight: 600;
        color: var(--grampsjs-text-secondary-color);
        margin: 6px 0 3px;
      }

      .family-link {
        background: none;
        border: none;
        padding: 2px 0;
        color: var(--md-sys-color-primary);
        cursor: pointer;
        font: inherit;
        text-align: left;
        text-decoration: none;
      }

      .family-link:hover {
        text-decoration: underline;
      }

      .problem-item {
        display: flex;
        align-items: flex-start;
        gap: 6px;
        font-size: 12.5px;
      }

      .kv-row {
        display: flex;
        justify-content: space-between;
        gap: 8px;
        font-size: 12px;
        padding: 2px 0;
      }

      .kv-key {
        color: var(--grampsjs-text-secondary-color);
      }

      .mono {
        font-family: var(--grampsjs-mono-font-family, monospace);
        font-size: 11.5px;
        word-break: break-all;
      }

      .muted {
        font-size: 12px;
        color: var(--grampsjs-text-secondary-color);
      }

      .privacy-box {
        padding: 12px;
        border-radius: 10px;
        background: var(--md-sys-color-surface-container-high);
        font-size: 12.5px;
        line-height: 1.4;
      }
    `
  }

  static get properties() {
    return {
      open: {type: Boolean},
      grampsId: {type: String},
      selectedPerson: {type: Object},
      _summary: {state: true},
      _loading: {state: true},
      _configuring: {state: true},
    }
  }

  constructor() {
    super()
    this.open = false
    this.grampsId = ''
    this.selectedPerson = null
    this._summary = null
    this._loading = false
    this._configuring = false
    this._fetchedId = ''
    this._fetchSeq = 0
  }

  get _panels() {
    return normalizePanels(this.appState?.settings?.lifeSummaryPanels)
  }

  willUpdate(changed) {
    if (
      (changed.has('open') || changed.has('grampsId')) &&
      this.open &&
      this.grampsId &&
      this.grampsId !== this._fetchedId
    ) {
      this._loadSummary(this.grampsId)
    }
    if (
      changed.has('selectedPerson') &&
      !this._summary &&
      this.selectedPerson
    ) {
      this._summary = fallbackSummaryFromPerson(this.selectedPerson)
    }
  }

  async _loadSummary(gid) {
    this._fetchedId = gid
    this._fetchSeq += 1
    const seq = this._fetchSeq
    this._loading = true
    const hasBridge = Boolean(this.appState?.dbInfo?.local_bridge?.enabled)
    if (hasBridge) {
      const res = await this.appState.apiGet(
        `/api/bridge/life-summary/${encodeURIComponent(gid)}`
      )
      if (seq !== this._fetchSeq) {
        return
      }
      this._loading = false
      if ('data' in res && res.data) {
        this._summary = res.data
        return
      }
    }
    const resFallback = await this.appState.apiGet(
      `/api/people/?gramps_id=${encodeURIComponent(gid)}&profile=all&extend=all`
    )
    if (seq !== this._fetchSeq) {
      return
    }
    this._loading = false
    const person = resFallback?.data?.[0] ?? this.selectedPerson
    this._summary = fallbackSummaryFromPerson(person)
  }

  _close() {
    fireEvent(this, 'life-summary:close', {})
  }

  _toggleConfig() {
    this._configuring = !this._configuring
  }

  _savePanels(nextPanels) {
    this.appState?.updateSettings?.(
      {
        lifeSummaryPanels: nextPanels.map(({id, visible}) => ({id, visible})),
      },
      false
    )
    this.requestUpdate()
  }

  _togglePanel(id) {
    const next = this._panels.map(p =>
      p.id === id ? {...p, visible: !p.visible} : p
    )
    this._savePanels(next)
  }

  _movePanel(index, delta) {
    const next = [...this._panels]
    const target = index + delta
    if (target < 0 || target >= next.length) {
      return
    }
    ;[next[index], next[target]] = [next[target], next[index]]
    this._savePanels(next)
  }

  _selectRelative(gid) {
    if (gid) {
      fireEvent(this, 'pedigree:person-selected', {grampsId: gid})
    }
  }

  render() {
    const summary = this._summary
    const lifeSpan = [summary?.birth, summary?.death]
      .filter(Boolean)
      .join(' – ')
    return html`
      <aside
        class="drawer ${this.open ? 'open' : ''}"
        aria-label="${this._('Life Summary')}"
        aria-hidden="${this.open ? 'false' : 'true'}"
      >
        <div class="header">
          <div class="title-block">
            <div class="name">${summary?.name || this.grampsId}</div>
            <div class="meta-line">
              ${this.grampsId}${lifeSpan ? ` · ${lifeSpan}` : ''}
            </div>
          </div>
          <div class="header-actions">
            <md-icon-button
              id="btn-configure-panels"
              aria-label="${this._('Customize panels')}"
              @click=${this._toggleConfig}
            >
              <grampsjs-icon
                path="${mdiCogOutline}"
                color="currentColor"
              ></grampsjs-icon>
            </md-icon-button>
            <md-icon-button
              id="btn-close-summary"
              aria-label="${this._('Close')}"
              @click=${this._close}
            >
              <grampsjs-icon
                path="${mdiClose}"
                color="currentColor"
              ></grampsjs-icon>
            </md-icon-button>
          </div>
        </div>
        <div class="body">
          ${this._configuring ? this._renderPanelConfig() : nothing}
          ${this._loading
            ? html`<p class="muted">${this._('Loading…')}</p>`
            : nothing}
          ${summary?.private
            ? html`
                <div class="privacy-box">
                  ${this._(
                    'Living or protected individual. Details, places, events, and source notes are hidden in Privacy Mode.'
                  )}
                </div>
              `
            : summary
            ? html`
                <div class="chip-row">
                  ${summary.gps_status
                    ? html`<span class="pill">${summary.gps_status}</span>`
                    : nothing}
                  ${summary.source_count > 0
                    ? html`<span class="pill">
                        ${summary.source_count} ${this._('sources')}
                      </span>`
                    : nothing}
                  ${summary.is_ai_draft && !summary.human_verified
                    ? html`<span class="pill hold">
                        ${this._('Unverified AI Draft')}
                      </span>`
                    : nothing}
                </div>
                ${summary.summary
                  ? html`<p class="summary-text">${summary.summary}</p>`
                  : nothing}
                ${this._panels
                  .filter(p => p.visible)
                  .map(p => this._renderPanel(p.id, summary))}
              `
            : nothing}
        </div>
      </aside>
    `
  }

  _renderPanelConfig() {
    const panels = this._panels
    return html`
      <div class="panel-config">
        ${panels.map(
          (panel, index) => html`
            <div class="config-row">
              <div class="config-label">
                <md-checkbox
                  ?checked=${panel.visible}
                  aria-label="${this._(panel.label)}"
                  @change=${() => this._togglePanel(panel.id)}
                ></md-checkbox>
                <span>${this._(panel.label)}</span>
              </div>
              <div class="config-arrows">
                <md-icon-button
                  aria-label="${this._('Move up')}: ${this._(panel.label)}"
                  ?disabled=${index === 0}
                  @click=${() => this._movePanel(index, -1)}
                >
                  <grampsjs-icon
                    path="${mdiArrowUp}"
                    color="currentColor"
                    height="18"
                    width="18"
                  ></grampsjs-icon>
                </md-icon-button>
                <md-icon-button
                  aria-label="${this._('Move down')}: ${this._(panel.label)}"
                  ?disabled=${index === panels.length - 1}
                  @click=${() => this._movePanel(index, 1)}
                >
                  <grampsjs-icon
                    path="${mdiArrowDown}"
                    color="currentColor"
                    height="18"
                    width="18"
                  ></grampsjs-icon>
                </md-icon-button>
              </div>
            </div>
          `
        )}
      </div>
    `
  }

  _renderPanel(id, summary) {
    if (id === 'problems') {
      const problems = summary.problems ?? []
      return html`
        <section class="card">
          <h3>${this._('Problem Alerts & Holds')}</h3>
          ${problems.length === 0
            ? html`<span class="pill ok">${this._('Clean')}</span>`
            : html`<ul class="item-list">
                ${problems.map(
                  pr => html`
                    <li class="problem-item">
                      <grampsjs-icon
                        path="${mdiAlertCircleOutline}"
                        height="16"
                        width="16"
                        color="${pr.severity === 'error'
                          ? '#c62828'
                          : pr.severity === 'warning'
                          ? '#d97706'
                          : '#607d8b'}"
                      ></grampsjs-icon>
                      <span>${pr.message}</span>
                    </li>
                  `
                )}
              </ul>`}
        </section>
      `
    }
    if (id === 'vitals') {
      const events = summary.events ?? []
      return html`
        <section class="card">
          <h3>${this._('Events & Source Quality')}</h3>
          ${events.length === 0
            ? html`<p class="muted">${this._('No recorded events.')}</p>`
            : html`<ul class="item-list">
                ${events.map(
                  ev => html`
                    <li class="item-row">
                      <strong>${ev.type}</strong>
                      ${ev.date ? ` · ${ev.date}` : ''}
                      ${ev.source_quality
                        ? html` <span class="pill">${ev.source_quality}</span>`
                        : nothing}
                      ${ev.read_status === 'image_read_by_eye'
                        ? html` <span class="pill ok">eye-read</span>`
                        : nothing}
                      ${ev.citation_count > 0
                        ? html` <span class="pill"
                            >${ev.citation_count} cite</span
                          >`
                        : nothing}
                      ${ev.place || ev.description
                        ? html`<div class="item-sub">
                            ${[ev.place, ev.description]
                              .filter(Boolean)
                              .join(' — ')}
                          </div>`
                        : nothing}
                    </li>
                  `
                )}
              </ul>`}
        </section>
      `
    }
    if (id === 'family') {
      const fam = summary.family ?? {}
      const renderGroup = (title, items) =>
        !items || items.length === 0
          ? nothing
          : html`
              <div class="family-group-label">${this._(title)}</div>
              <ul class="item-list">
                ${items.map(
                  person => html`
                    <li class="item-row">
                      <button
                        type="button"
                        class="family-link"
                        @click=${() => this._selectRelative(person.gramps_id)}
                      >
                        ${person.name} (${person.gramps_id})
                      </button>
                      ${person.role ? ` · ${person.role}` : ''}
                      ${isHoldRelation(person.relation)
                        ? html` <span class="pill hold"
                            >${person.relation}</span
                          >`
                        : nothing}
                    </li>
                  `
                )}
              </ul>
            `
      return html`
        <section class="card">
          <h3>${this._('Family Relationships')}</h3>
          ${renderGroup('Parents', fam.parents)}
          ${renderGroup('Spouses', fam.spouses)}
          ${renderGroup('Siblings', fam.siblings)}
          ${renderGroup('Children', fam.children)}
        </section>
      `
    }
    if (id === 'associations') {
      const list = summary.associations ?? []
      return html`
        <section class="card">
          <h3>${this._('Associations (FAN Club)')}</h3>
          ${list.length === 0
            ? html`<p class="muted">
                ${this._('No witness or co-resident links indexed.')}
              </p>`
            : html`<ul class="item-list">
                ${list.map(
                  a => html`
                    <li class="item-row">
                      ${a.gramps_id
                        ? html`<button
                            type="button"
                            class="family-link"
                            @click=${() => this._selectRelative(a.gramps_id)}
                          >
                            ${a.name}
                          </button>`
                        : html`<strong>${a.name}</strong>`}
                      <span class="pill">${a.role}</span>
                      ${a.context || a.date
                        ? html`<div class="item-sub">
                            ${[a.date, a.context].filter(Boolean).join(' · ')}
                          </div>`
                        : nothing}
                    </li>
                  `
                )}
              </ul>`}
        </section>
      `
    }
    if (id === 'research') {
      const extEntries = Object.entries(summary.external_ids ?? {})
      const qs = summary.open_questions ?? []
      const drives = summary.drive_ids ?? []
      return html`
        <section class="card">
          <h3>${this._('Research Notes & IDs')}</h3>
          ${summary.vault_path
            ? html`<div class="kv-row">
                <span class="kv-key">${this._('Vault file')}</span>
                <span class="mono">${summary.vault_path}</span>
              </div>`
            : nothing}
          ${extEntries.map(
            ([k, v]) => html`
              <div class="kv-row">
                <span class="kv-key">${k}</span>
                <span class="mono">${v}</span>
              </div>
            `
          )}
          ${drives.length > 0
            ? html`
                <div class="family-group-label">${this._('Drive Files')}</div>
                <ul class="item-list">
                  ${drives.map(
                    d => html`<li class="item-sub mono">${d.id}</li>`
                  )}
                </ul>
              `
            : nothing}
          ${qs.length > 0
            ? html`
                <div class="family-group-label">
                  ${this._('Open Questions')}
                </div>
                <ul class="item-list">
                  ${qs.map(
                    q => html`
                      <li class="item-row">
                        <span
                          class="pill ${q.priority === 'High' ? 'error' : ''}"
                        >
                          ${q.priority}
                        </span>
                        ${q.title}
                      </li>
                    `
                  )}
                </ul>
              `
            : nothing}
        </section>
      `
    }
    return nothing
  }
}

window.customElements.define(
  'grampsjs-life-summary-drawer',
  GrampsjsLifeSummaryDrawer
)
