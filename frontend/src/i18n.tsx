/**
 * Console i18n — English and Chinese, no external dependency.
 *
 * A flat message catalog per language; `t(key, vars)` interpolates `{name}`
 * placeholders. The Chinese catalog is type-checked against the English one
 * (same key set), so a missing translation is a compile error, not a
 * runtime surprise. Language persists in localStorage; default is English.
 */

import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

export type Lang = 'en' | 'zh'

/* eslint-disable next-line no-restricted-syntax -- flat catalogs are fine */
const en = {
  // --- shell ---
  'nav.report': 'Overview',
  'nav.assets': 'Assets',
  'nav.services': 'Services',
  'nav.topology': 'Dependency graph',
  'nav.planner': 'Maintenance planner',
  'nav.evidence': 'Evidence',
  'nav.inventory': 'Data quality',
  'nav.workorders': 'Work orders · InsmartFix',
  'seg.cold_chain': 'Cold chain',
  'seg.aidc': 'AIDC data center',
  'seg.hospital': 'Hospital',
  'topbar.shadow': 'Shadow mode',
  'topbar.readonly': 'Read-only · zero control authority',
  'landing.eyebrow': 'Site overview',
  'landing.title': 'UptimeTwin Console',
  'picker.choose': 'Choose a site',
  'picker.loading': 'Loading sites…',
  'picker.empty':
    'No sites yet — create the first one below to start the onboarding scan.',
  'picker.newSite': 'New site',
  'picker.namePlaceholder': 'site name, e.g. Riverside Cold Storage',
  'picker.create': 'Create',

  // --- sidebar footer: user panel ---
  'user.title': 'Current user',
  'user.empty': 'No users yet — add the first operator below.',
  'user.switch': 'Switch user',
  'user.add': 'Add user',
  'user.namePlaceholder': 'name, e.g. Alice Chen',
  'user.rolePlaceholder': 'role (optional), e.g. operator',
  'user.addButton': 'Add',
  'user.noRole': 'no role',
  'user.language': 'Language',
  'user.attribution':
    'Identity records who confirms work orders and approves tier overrides. No passwords — the console is read-only shadow mode.',

  // --- sidebar footer: settings panel ---
  'settings.title': 'Settings',
  'settings.language': 'Language',
  'settings.shadowTitle': 'Shadow mode',
  'settings.shadow':
    'Outputs are logged and timestamped for validation before events. No notifications go to operations and no confirm actions are available — this product has zero control authority over equipment.',
  'settings.identityTitle': 'Users',
  'settings.identity':
    'Multi-user is attribution, not access control: the selected user prefills confirmation and approval fields. There are no passwords or permissions yet.',

  // --- shared actions / states ---
  'action.run': 'Run new assessment',
  'action.assessing': 'Assessing…',
  'action.reload': 'Reload',
  'state.loading': 'Loading latest assessment…',
  'state.noAssessments':
    'No assessments yet — run one, or start from Data quality and the dependency graph.',
  'state.fromVersion':
    'From assessment of graph version v{n} — {count} on the critical paths.',
  'state.noCitations': 'no citations',
  'state.none': 'none',
  'state.retry': 'retry',

  // --- status badges ---
  'status.elevated': 'Elevated',
  'status.watch': 'Watch',
  'status.normal': 'Normal',
  'status.abstained': 'Abstained',

  // --- findings ---
  'finding.single_point_of_failure': 'Single point of failure',
  'finding.missing_redundancy': 'Missing redundancy',
  'finding.unserved_service': 'Unserved service',
  'finding.life_safety_isolation': 'Life-safety isolation',
  'finding.thermal_buffer_short': 'Thermal buffer < response time',
  'badge.lifeSafety': 'life safety',

  // --- report (Overview) ---
  'report.title': 'Assessment report',
  'report.back': 'Back to topology',
  'report.loadingHistory': 'Loading assessment history…',
  'report.noneYet':
    'No assessments yet. Commit a topology version, then run the first assessment.',
  'report.stored': 'Stored assessments',
  'report.heroAllTierC': 'All Tier C services within tolerance',
  'report.heroAll': 'All services within tolerance',
  'report.heroAttentionTier': '{n} Tier C services need attention',
  'report.heroAttentionPlain': '{n} services need attention',
  'report.topIssue': 'Top issue: {title}.',
  'report.noFindings': 'No findings — every service tolerates a first fault.',
  'report.pinned':
    'Pinned to graph version v{n} — this report is stored and reproducible byte-for-byte. States come from the deterministic assessment; 72 h probabilistic risk (90% intervals) needs the forecasting module, which is off by default.',
  'report.recomputed': 'Recomputed {ts} · model RDS v1.2',
  'report.statElevated': 'Critical services elevated',
  'report.statTierCNote': 'Tier C services, deterministic state',
  'report.statAssessedNote': 'assessed services',
  'report.withGaps': '{n} with data gaps',
  'report.noGaps': 'no data gaps',
  'report.statLowest': 'Lowest redundancy now',
  'report.statDesign': 'design',
  'report.statInterrupts': '→ first fault interrupts',
  'report.allTolerated': 'all first faults tolerated',
  'report.spofNote': '{id} — {n} SPOF(s)',
  'report.statTimeToLoss': 'Shortest time to loss',
  'report.noThermal': 'no thermal buffers on this site',
  'report.thermalNote': '{id} · thermal buffer vs {r} h response · p10 forecasting off',
  'report.statEvidence': 'Evidence coverage',
  'report.evidenceNote':
    'Tier C services with ≥ 1 evidence citation ({a}/{b}) · RDS S-2.3 gate rate not yet computed',
  'report.findingsTitle': 'Findings (ranked)',
  'report.tableTitle': 'Service risk table',
  'report.whyTitle': 'Why this rank — {name}',
  'report.whyCriticality':
    'Criticality {score} ({level}) from: {drivers}. {tolerance}',
  'report.tolerated': 'A first fault is tolerated',
  'report.interrupts': 'A first fault interrupts this service',
  'report.concurrentTail':
    ', and {n} further concurrent fault(s) beyond the first remain tolerated.',
  'report.noConcurrentTail': ' with no tolerance beyond the first fault.',
  'report.whySpofs': 'Single points of failure: {list}.',
  'report.whyThermal': 'Thermal buffer after worst fault: {value}.',
  'report.whyGaps': 'Data gaps (shown as gaps, never guessed): {gaps}.',
  'report.modelStatus':
    'Model status: deterministic RDS v1.2 assessment · probabilistic 72 h risk abstains (forecasting module off).',
  'report.assetsTitle': 'Assets',
  'report.gapsTitle': 'Data gaps',
  'report.gapsNone': 'None.',
  'report.questionsTitle': 'Open questions',
  'report.shadowNotice':
    'Shadow mode: outputs are logged and timestamped for validation before events. No notifications go to operations and no confirm actions are available — this product has zero control authority over equipment.',

  // --- report: thermal cells ---
  'thermal.noDeficit': 'no deficit',
  'thermal.bufferUnscored': 'buffer {h} h (response unscored)',
  'thermal.vsResponse': '{b} h vs {r} h response',

  // --- report: forecasts ---
  'forecasts.title': 'Risk forecasts (WP2, feature-flagged)',
  'forecasts.note':
    'Informational estimates with uncertainty bounds — reported, not gated, and nothing in the system acts on them. No equipment control exists in this product.',
  'forecasts.pFault': 'p(fault, {d}d)',
  'forecasts.band': '95% band',
  'forecasts.abstained': 'abstained — {reason}',
  'th.asset': 'Asset',
  'th.score': 'Score',
  'th.redundancy': 'Redundancy',
  'th.basis': 'Basis',
  'th.service': 'Service',
  'th.tier': 'Tier',
  'th.state': 'State',
  'th.criticality': 'Criticality',
  'th.thermalBuffer': 'Thermal buffer',
  'th.firstFault': 'First fault',
  'th.spofs': 'SPOFs',
  'th.exposes': 'Exposes',
  'th.absorbed': 'Absorbed',

  // --- citations ---
  'citation.record': 'provenance #{id}',

  // --- assets screen ---
  'assets.title': 'Assets',
  'assets.note':
    'Every asset behind the assessed services, with the services it supports and its deterministic criticality state. Per the product spec this is a drill-down — the service ranking stays on Overview. Health scores (S(90 d)), degradation mechanisms and critical-spare coverage require the M2 / MRO modules, which are not wired to this backend yet.',
  'assets.thSystemClass': 'System · class',
  'assets.thSupports': 'Supports (services)',
  'assets.thTolerates': 'Tolerates (services)',
  'assets.thEvidence': 'Evidence',
  'assets.citations': '{n} citation(s)',

  // --- services screen ---
  'services.title': 'Services',
  'services.note':
    'Every assessed service with its tier, redundancy margin, thermal buffer and evidence. Risk history and tier-override history are computed by the backend (stored assessment snapshots and approved overrides) — the UI integration for those histories is next, and nothing is simulated in the meantime.',
  'services.selectNote':
    'Select a service on Overview to see its ranking rationale; full detail per service is below.',
  'services.thState': 'State',
  'services.thTier': 'Tier (RDS S-1)',
  'services.thRedundancy': 'Redundancy',
  'services.thThermal': 'Thermal buffer (M3-C)',
  'services.thVariable': 'Service variable',
  'services.thEvidence': 'Evidence',
  'services.thGaps': 'Data gaps',
  'services.thRiskHistory': 'Risk history (30 d)',
  'services.thOverrideHistory': 'Tier override history',
  'services.criticalityLine': 'criticality {score} — {drivers}',
  'services.ciLine': 'CI {ci} = C {c} × K {k} × T {t}',
  'services.lifeSafetyAttr': '· life-safety attribute',
  'services.noTier': '(pre-v1.2 report: no tier stored)',
  'services.designLine': 'design {design}; a first fault is {verdict}',
  'services.tolerated': 'tolerated',
  'services.notTolerated': 'NOT tolerated — interrupts the service',
  'services.concurrent': '· {n} further concurrent fault(s) tolerated',
  'services.spofLine': '· SPOF(s): {list}',
  'services.noPostFaultDeficit': 'no post-fault deficit',
  'services.afterWorst': '{h} h after the worst fault',
  'services.vsResponse': 'vs {r} h response',
  'services.responseUnknown':
    '(response time unknown — scored without response comparison)',
  'services.rideThrough': '· ride-through {n} min',
  'services.noThermalAttrs': '(no thermal attributes)',
  'services.variableNotRecorded': '(service variable not recorded)',
  'services.variableUnknownNow': 'unknown now',
  'services.variableNow': '{t} °C now',
  'services.variableLimit': '· limit ≤ {t} °C',
  'services.riskHistoryPending':
    'History rendering is not wired into this screen yet — the risk-history API is live and integration is next. No values are invented here.',
  'services.overrideHistoryPending':
    'History rendering is not wired into this screen yet — the tier-override API is live and integration is next. No values are invented here.',

  // --- topology screen ---
  'topology.title': 'Topology review — version {n}',
  'topology.intro':
    'Confirm which assets serve which services. Redundancy: N fails on the first fault, N+1 absorbs one, 2N absorbs a full path. Group redundant suppliers with the same member-group name.',
  'topology.assetsTitle': 'Assets from inventory ({n})',
  'topology.servicesTitle': 'Services ({n})',
  'topology.servicesEmpty':
    'No services defined yet — add at least one (e.g. “SVC-POWER” or “SVC-REFRIG-CR1”).',
  'topology.fromInventory': '(from inventory)',
  'topology.new': '(new)',
  'topology.servicePlaceholder': 'new service key, e.g. SVC-POWER',
  'topology.addService': 'Add service',
  'topology.dependencies': 'Dependencies',
  'topology.thSupplier': 'Supplier',
  'topology.thServes': 'Serves',
  'topology.thMemberGroup': 'Member group',
  'topology.groupPlaceholder': 'e.g. power_sources',
  'topology.remove': 'remove',
  'topology.addDependency': 'Add dependency',
  'topology.commit': 'Commit topology version',
  'topology.committing': 'Committing…',
  'topology.loading': 'Loading graph…',
  'topology.graphUnavailable': 'graph unavailable',
  'topology.invalidServiceKey':
    'service key "{name}" must be 1-120 chars of letters/digits/._- and unique',
  'topology.unknownType': 'unknown type',

  // --- inventory screen ---
  'inventory.title': 'Inventory — {name}',
  'inventory.hasVersion':
    '{name} already has a committed graph version. Imports never overwrite topology — continue to topology review instead.',
  'inventory.goTopology': 'Go to topology review',
  'inventory.intro':
    'Paste or upload an equipment inventory (CSV or JSON). The parse is a dry run — nothing is committed until you import, and ambiguous rows are flagged, never guessed.',
  'inventory.upload': 'Upload file',
  'inventory.preview': 'Preview parse',
  'inventory.parsing': 'Parsing…',
  'inventory.import': 'Import as version 1',
  'inventory.importing': 'Importing…',
  'inventory.readFailed': 'could not read {name}: {error}',
  'inventory.previewTitle': 'Preview of {name}',
  'inventory.noRows': 'No rows found in this file.',
  'inventory.parseable': '{n} parseable row(s)',
  'inventory.needAttention': '{n} need attention below',
  'inventory.thRow': 'Row',
  'inventory.thReason': 'Reason',
  'inventory.thDetail': 'Detail',

  // --- planner screen ---
  'planner.title': 'Maintenance planner',
  'planner.note':
    'Plan simulation is live in the backend: the deterministic do(a) comparison (baseline vs taking assets offline, through the same scoring engine) is available over the API. This screen does not yet render plan cards — UI integration is next. Plans are never issued automatically; nothing here runs equipment (shadow mode, zero control authority). Below is the real planning-readiness data the planner consumes.',
  'planner.timeToLossTitle': 'Time-to-loss inputs (deterministic)',
  'planner.timeToLossNote':
    'Thermal buffer after the worst fault against the response target. Where buffer < response, any maintenance window touching the serving chain eats an already-negative margin — the constraint the planner flags first. Probabilistic risk curves over the horizon (the spec’s 90% bands) need the default-off forecasting module.',
  'planner.thBuffer': 'Buffer vs response',
  'planner.thRideThrough': 'Ride-through',
  'planner.constraintsTitle': 'Redundancy constraints a plan must respect',
  'planner.constraintsNote':
    'Services that already lose their first fault, or that hang on a single point of failure. Work orders carry these as start conditions (e.g. “start only if the CDU group has ≥ 5 available”).',
  'planner.thConcurrent': 'Concurrent margin',
  'planner.beyondFirst': '{n} fault(s) beyond the first',
  'planner.noneBeyondFirst': 'none beyond the first',
  'planner.noThermalSite': 'No thermal buffers recorded on this site.',
  'planner.noConstrained': 'No redundancy-constrained services.',
  'planner.unavailable':
    'Not yet rendered on this screen (never simulated): plan cards with peak risk and expected 7-day loss, per-plan risk curves, parts/technician feasibility via InsmartFix /resources, tenant-calendar conflict checks, work-order preview, and the confirm-and-create action. The deterministic simulation API is live; UI integration is next, portfolio-level planning follows in R3.',
  'planner.abstainedTitle':
    'response time unknown — margin cannot be scored',
  'planner.abstained': '■ abstained',
  'planner.rideThrough': '{n} min',
  'planner.bufferTight': '{b} h < {r} h response',
  'planner.bufferOk': '{b} h ≥ {r} h response',
  'planner.noDeficit': 'no deficit',

  // --- evidence screen ---
  'evidence.title': 'Evidence',
  'evidence.note':
    'Every evidence record cited by the latest assessment (findings, services, assets), grouped by source type. Per-source citation counts on the other screens point at these records. Record-level time and content hashes are live on the provenance API — per-record hash display lands with the history integration.',
  'evidence.filterPlaceholder':
    'filter by claim, source type, record # or citing output…',
  'evidence.fromVersion':
    'From assessment of graph version v{n} — {count} distinct record(s){matching}. Records marked ▲ observation are recorded events or measurements (alarms, sensors); the rest are imported design or entry records.',
  'evidence.matching': ', {n} matching',
  'evidence.observation': '▲ observation',
  'evidence.observationTitle': 'observed record — an event or measurement captured by the system',
  'evidence.record': '· record',
  'evidence.noMatch': 'No records match this filter.',
  'evidence.noRecords': 'No evidence records in this assessment.',
  'evidence.empty':
    'No assessments yet — evidence appears after the first assessment run.',
  'evidence.thRecord': 'Record',
  'evidence.thClaim': 'Claim',
  'evidence.thCitedBy': 'Cited by',
  'evidence.citedByFinding': 'Finding: {title}',
  'evidence.citedByService': 'Service: {name} ({id})',
  'evidence.citedByAsset': 'Asset: {name}',
  'kind.inventory_import': 'Inventory import',
  'kind.technician_entry': 'Technician entry',
  'kind.oem_doc': 'OEM document',
  'kind.alarm': 'Alarm',
  'kind.work_order': 'Work order',
  'kind.sensor': 'Sensor',

  // --- work orders screen ---
  'workorders.title': 'Work orders · InsmartFix',
  'workorders.note':
    'The shadow-mode lifecycle is live in the backend: draft → awaiting confirmation → confirmed → in progress, transition rules enforced and a named human confirmation required. Orders are created and read over the API; this screen does not yet create or list them — UI integration is next. In shadow mode nothing executes and this product has zero control authority: an order is a proposal a person confirms.',
  'workorders.constraintsTitle': 'Constraints work orders carry as start conditions',
  'workorders.constraintsNote':
    'From the latest assessment — the redundancy conditions any maintenance work order must satisfy before starting (RDS S-5.1 pauses orders when a constraint is no longer met).',
  'workorders.spofTitle': 'Single points of failure',
  'workorders.thWhySpof': 'Why it is a SPOF',
  'workorders.thRisksTo': 'Risks to service',
  'workorders.noSpofs': 'No single points of failure in the current assessment.',
  'workorders.noToleranceTitle': 'Services with no tolerance beyond the first fault',
  'workorders.thFirstFault': 'First fault',
  'workorders.thMargin': 'Margin beyond the first',
  'workorders.interrupts': 'interrupts the service',
  'workorders.furtherFaults': '{n} further fault(s)',
  'workorders.noneRemaining': 'none',
  'workorders.unavailable':
    'Not yet rendered on this screen (never simulated): draft orders, approval workflow, InsmartFix status columns, pause-and-resume banners with re-simulation, and structured close-out (finding codes, parts, actual MTTR). The lifecycle API is live; UI integration is next, and the InsmartFix integration arrives with R2/R3.',
} as const

export type MessageKey = keyof typeof en

const zh: Record<MessageKey, string> = {
  // --- shell ---
  'nav.report': '总览',
  'nav.assets': '资产',
  'nav.services': '服务',
  'nav.topology': '依赖图',
  'nav.planner': '维护计划',
  'nav.evidence': '证据',
  'nav.inventory': '数据质量',
  'nav.workorders': '工单 · InsmartFix',
  'seg.cold_chain': '冷链',
  'seg.aidc': 'AIDC 数据中心',
  'seg.hospital': '医院',
  'topbar.shadow': '影子模式',
  'topbar.readonly': '只读 · 零控制权限',
  'landing.eyebrow': '站点概览',
  'landing.title': 'UptimeTwin 控制台',
  'picker.choose': '选择站点',
  'picker.loading': '正在加载站点…',
  'picker.empty': '还没有站点——请在下方创建第一个站点，开始接入扫描。',
  'picker.newSite': '新建站点',
  'picker.namePlaceholder': '站点名称，例如：滨江冷库',
  'picker.create': '创建',

  // --- 用户面板 ---
  'user.title': '当前用户',
  'user.empty': '还没有用户——请在下方添加第一位操作员。',
  'user.switch': '切换用户',
  'user.add': '新增用户',
  'user.namePlaceholder': '姓名，例如：陈丽',
  'user.rolePlaceholder': '角色（可选），例如：运营',
  'user.addButton': '添加',
  'user.noRole': '无角色',
  'user.language': '界面语言',
  'user.attribution':
    '用户身份用于记录谁确认工单、谁批准层级覆盖。无密码——控制台为只读影子模式。',

  // --- 设置面板 ---
  'settings.title': '设置',
  'settings.language': '界面语言',
  'settings.shadowTitle': '影子模式',
  'settings.shadow':
    '输出在事件之前记录并加盖时间戳，供事后验证。不向运维发送通知，也没有确认操作——本产品对设备拥有零控制权限。',
  'settings.identityTitle': '用户',
  'settings.identity':
    '多用户是归属记录，不是访问控制：所选用户会预填确认与批准字段。目前没有密码与权限体系。',

  // --- 共享操作 / 状态 ---
  'action.run': '运行新评估',
  'action.assessing': '评估中…',
  'action.reload': '刷新',
  'state.loading': '正在加载最新评估…',
  'state.noAssessments': '暂无评估——请运行一次评估，或从数据质量与依赖图开始。',
  'state.fromVersion': '来自图版本 v{n} 的评估——关键路径上有 {count} 项。',
  'state.noCitations': '无引用',
  'state.none': '无',
  'state.retry': '重试',

  // --- 状态徽章 ---
  'status.elevated': '升高',
  'status.watch': '关注',
  'status.normal': '正常',
  'status.abstained': '弃算',

  // --- 发现 ---
  'finding.single_point_of_failure': '单点故障',
  'finding.missing_redundancy': '缺少冗余',
  'finding.unserved_service': '未被支撑的服务',
  'finding.life_safety_isolation': '生命安全隔离',
  'finding.thermal_buffer_short': '热缓冲 < 响应时间',
  'badge.lifeSafety': '生命安全',

  // --- 报告（总览）---
  'report.title': '评估报告',
  'report.back': '返回拓扑',
  'report.loadingHistory': '正在加载评估历史…',
  'report.noneYet': '暂无评估。请先提交拓扑版本，再运行首次评估。',
  'report.stored': '已存评估',
  'report.heroAllTierC': '所有 Tier C 服务均在容差内',
  'report.heroAll': '所有服务均在容差内',
  'report.heroAttentionTier': '{n} 个 Tier C 服务需要关注',
  'report.heroAttentionPlain': '{n} 个服务需要关注',
  'report.topIssue': '首要问题：{title}。',
  'report.noFindings': '无发现——每个服务都能容忍首个故障。',
  'report.pinned':
    '锚定于图版本 v{n}——本报告已存储并可逐字节复现。状态来自确定性评估；72 小时概率风险（90% 区间）需要默认关闭的预测模块。',
  'report.recomputed': '重新计算于 {ts} · 模型 RDS v1.2',
  'report.statElevated': '关键服务异常',
  'report.statTierCNote': 'Tier C 服务，确定性状态',
  'report.statAssessedNote': '已评估服务',
  'report.withGaps': '{n} 个存在数据缺口',
  'report.noGaps': '无数据缺口',
  'report.statLowest': '当前最低冗余',
  'report.statDesign': '设计值',
  'report.statInterrupts': '→ 首个故障即中断',
  'report.allTolerated': '所有首故障均可容忍',
  'report.spofNote': '{id} — {n} 个单点故障',
  'report.statTimeToLoss': '最短失效时间',
  'report.noThermal': '本站点无热缓冲数据',
  'report.thermalNote': '{id} · 热缓冲 vs {r} 小时响应 · p10 预测已关闭',
  'report.statEvidence': '证据覆盖率',
  'report.evidenceNote':
    '拥有至少 1 条证据引用的 Tier C 服务（{a}/{b}）· RDS S-2.3 门槛率尚未计算',
  'report.findingsTitle': '发现（按优先级）',
  'report.tableTitle': '服务风险表',
  'report.whyTitle': '为何此排名——{name}',
  'report.whyCriticality': '关键度 {score}（{level}），依据：{drivers}。{tolerance}',
  'report.tolerated': '首个故障可被容忍',
  'report.interrupts': '首个故障会中断此服务',
  'report.concurrentTail': '，且在首个故障之外还可容忍 {n} 个并发故障。',
  'report.noConcurrentTail': '，首个故障之外无容忍能力。',
  'report.whySpofs': '单点故障：{list}。',
  'report.whyThermal': '最严重故障后的热缓冲：{value}。',
  'report.whyGaps': '数据缺口（如实显示，绝不猜测）：{gaps}。',
  'report.modelStatus':
    '模型状态：确定性 RDS v1.2 评估 · 72 小时概率风险弃算（预测模块关闭）。',
  'report.assetsTitle': '资产',
  'report.gapsTitle': '数据缺口',
  'report.gapsNone': '无。',
  'report.questionsTitle': '待确认问题',
  'report.shadowNotice':
    '影子模式：输出在事件之前记录并加盖时间戳，供事后验证。不向运维发送通知，也没有确认操作——本产品对设备拥有零控制权限。',

  // --- 热缓冲单元格 ---
  'thermal.noDeficit': '无缺口',
  'thermal.bufferUnscored': '缓冲 {h} 小时（响应时间未评分）',
  'thermal.vsResponse': '{b} 小时 vs {r} 小时响应',

  // --- 预测 ---
  'forecasts.title': '风险预测（WP2，特性开关）',
  'forecasts.note':
    '带不确定性边界的信息性估计——仅报告、不设门槛，系统内没有任何环节据此行动。本产品不存在设备控制。',
  'forecasts.pFault': 'p(故障, {d}天)',
  'forecasts.band': '95% 区间',
  'forecasts.abstained': '弃算——{reason}',
  'th.asset': '资产',
  'th.score': '分数',
  'th.redundancy': '冗余',
  'th.basis': '依据',
  'th.service': '服务',
  'th.tier': '层级',
  'th.state': '状态',
  'th.criticality': '关键度',
  'th.thermalBuffer': '热缓冲',
  'th.firstFault': '首故障',
  'th.spofs': '单点故障',
  'th.exposes': '暴露（服务）',
  'th.absorbed': '吸收（服务）',

  // --- 引用 ---
  'citation.record': '出处 #{id}',

  // --- 资产页 ---
  'assets.title': '资产',
  'assets.note':
    '已评估服务背后的每一项资产，及其支撑的服务与确定性关键度状态。按产品规格这是下钻视图——服务排名保留在总览。健康分（S(90 天)）、退化机理与关键备件覆盖需要 M2 / MRO 模块，尚未接入此后端。',
  'assets.thSystemClass': '系统 · 类别',
  'assets.thSupports': '支撑（服务）',
  'assets.thTolerates': '容忍（服务）',
  'assets.thEvidence': '证据',
  'assets.citations': '{n} 条引用',

  // --- 服务页 ---
  'services.title': '服务',
  'services.note':
    '每个已评估服务的层级、冗余裕度、热缓冲与证据。风险历史与层级覆盖历史由后端计算（存储的评估快照与已批准覆盖）——这两个历史的界面接入是下一步，期间不模拟任何数值。',
  'services.selectNote':
    '在总览中选择服务可查看其排名依据；每个服务的完整明细如下。',
  'services.thState': '状态',
  'services.thTier': '层级（RDS S-1）',
  'services.thRedundancy': '冗余',
  'services.thThermal': '热缓冲（M3-C）',
  'services.thVariable': '服务变量',
  'services.thEvidence': '证据',
  'services.thGaps': '数据缺口',
  'services.thRiskHistory': '风险历史（30 天）',
  'services.thOverrideHistory': '层级覆盖历史',
  'services.criticalityLine': '关键度 {score}——{drivers}',
  'services.ciLine': 'CI {ci} = C {c} × K {k} × T {t}',
  'services.lifeSafetyAttr': '· 生命安全属性',
  'services.noTier': '（v1.2 之前的报告：未存层级）',
  'services.designLine': '设计 {design}；首个故障{verdict}',
  'services.tolerated': '可容忍',
  'services.notTolerated': '不可容忍——会中断服务',
  'services.concurrent': '· 还可容忍 {n} 个并发故障',
  'services.spofLine': '· 单点故障：{list}',
  'services.noPostFaultDeficit': '故障后无缺口',
  'services.afterWorst': '最严重故障后 {h} 小时',
  'services.vsResponse': 'vs {r} 小时响应',
  'services.responseUnknown': '（响应时间未知——评分未含响应对比）',
  'services.rideThrough': '· 持续时间 {n} 分钟',
  'services.noThermalAttrs': '（无热属性）',
  'services.variableNotRecorded': '（未记录服务变量）',
  'services.variableUnknownNow': '当前未知',
  'services.variableNow': '当前 {t} °C',
  'services.variableLimit': '· 上限 ≤ {t} °C',
  'services.riskHistoryPending':
    '历史渲染尚未接入此页面——风险历史 API 已上线，界面接入是下一步。此处不编造任何数值。',
  'services.overrideHistoryPending':
    '历史渲染尚未接入此页面——层级覆盖 API 已上线，界面接入是下一步。此处不编造任何数值。',

  // --- 拓扑页 ---
  'topology.title': '拓扑确认——版本 {n}',
  'topology.intro':
    '确认哪些资产支撑哪些服务。冗余：N 在首个故障即失效，N+1 吸收一个故障，2N 吸收整条路径。用相同的成员组名称为冗余供方分组。',
  'topology.assetsTitle': '来自清单的资产（{n}）',
  'topology.servicesTitle': '服务（{n}）',
  'topology.servicesEmpty':
    '尚未定义服务——请至少添加一个（例如 “SVC-POWER” 或 “SVC-REFRIG-CR1”）。',
  'topology.fromInventory': '（来自清单）',
  'topology.new': '（新增）',
  'topology.servicePlaceholder': '新服务键，例如 SVC-POWER',
  'topology.addService': '添加服务',
  'topology.dependencies': '依赖关系',
  'topology.thSupplier': '供方',
  'topology.thServes': '支撑',
  'topology.thMemberGroup': '成员组',
  'topology.groupPlaceholder': '例如 power_sources',
  'topology.remove': '移除',
  'topology.addDependency': '添加依赖',
  'topology.commit': '提交拓扑版本',
  'topology.committing': '提交中…',
  'topology.loading': '正在加载图…',
  'topology.graphUnavailable': '图不可用',
  'topology.invalidServiceKey':
    '服务键 “{name}” 须为 1–120 个字母/数字/._- 字符且唯一',
  'topology.unknownType': '未知类型',

  // --- 清单页 ---
  'inventory.title': '清单——{name}',
  'inventory.hasVersion':
    '{name} 已有已提交的图版本。导入从不覆盖拓扑——请前往拓扑确认。',
  'inventory.goTopology': '前往拓扑确认',
  'inventory.intro':
    '粘贴或上传设备清单（CSV 或 JSON）。解析为试运行——在导入之前不会提交任何内容，歧义行会被标记而绝不猜测。',
  'inventory.upload': '上传文件',
  'inventory.preview': '预览解析',
  'inventory.parsing': '解析中…',
  'inventory.import': '导入为版本 1',
  'inventory.importing': '导入中…',
  'inventory.readFailed': '无法读取 {name}：{error}',
  'inventory.previewTitle': '{name} 预览',
  'inventory.noRows': '文件中未找到数据行。',
  'inventory.parseable': '{n} 行可解析',
  'inventory.needAttention': '{n} 行需在下方处理',
  'inventory.thRow': '行',
  'inventory.thReason': '原因',
  'inventory.thDetail': '明细',

  // --- 计划页 ---
  'planner.title': '维护计划',
  'planner.note':
    '计划模拟已在后端上线：确定性 do(a) 对比（基线与资产离线，经由同一评分引擎）可通过 API 调用。此页面尚未渲染计划卡——界面接入是下一步。计划从不自动下发；这里没有任何环节运行设备（影子模式，零控制权限）。下方是计划引擎将消费的真实规划就绪数据。',
  'planner.timeToLossTitle': '失效时间输入（确定性）',
  'planner.timeToLossNote':
    '最严重故障后的热缓冲与响应目标对比。当缓冲 < 响应时，任何触及供力链的维护窗口都在消耗已经为负的裕度——这是计划引擎首先标记的约束。周期内的概率风险曲线（规格中的 90% 区间）需要默认关闭的预测模块。',
  'planner.thBuffer': '缓冲 vs 响应',
  'planner.thRideThrough': '持续时间',
  'planner.constraintsTitle': '计划必须遵守的冗余约束',
  'planner.constraintsNote':
    '已会失去首个故障的服务，或悬挂在单点故障上的服务。工单将这些作为开工条件（例如“仅当 CDU 组可用数 ≥ 5 时开工”）。',
  'planner.thConcurrent': '并发裕度',
  'planner.beyondFirst': '首个故障之外还可容忍 {n} 个',
  'planner.noneBeyondFirst': '首个故障之外为零',
  'planner.noThermalSite': '本站点未记录热缓冲。',
  'planner.noConstrained': '无受冗余约束的服务。',
  'planner.unavailable':
    '此页面尚未渲染（绝不模拟）：带峰值风险与预期 7 天损失的计划卡、逐计划风险曲线、经由 InsmartFix /resources 的备件/技师可行性、租户日历冲突检查、工单预览与确认创建操作。确定性模拟 API 已上线；界面接入是下一步，组合级规划在 R3 跟进。',
  'planner.abstainedTitle': '响应时间未知——无法评分裕度',
  'planner.abstained': '■ 弃算',
  'planner.rideThrough': '{n} 分钟',
  'planner.bufferTight': '{b} 小时 < {r} 小时响应',
  'planner.bufferOk': '{b} 小时 ≥ {r} 小时响应',
  'planner.noDeficit': '无缺口',

  // --- 证据页 ---
  'evidence.title': '证据',
  'evidence.note':
    '最新评估引用的每条证据记录（发现、服务、资产），按来源类型分组。其他页面的分组引用计数指向这些记录。记录级时间与内容哈希已在出处 API 上线——逐条哈希显示将随历史接入一同落地。',
  'evidence.filterPlaceholder': '按声明、来源类型、记录编号或引用方过滤…',
  'evidence.fromVersion':
    '来自图版本 v{n} 的评估——共 {count} 条独立记录{matching}。标记 ▲ 观测的记录是记录在案的事件或测量（告警、传感器）；其余为导入的设计或录入记录。',
  'evidence.matching': '，{n} 条匹配',
  'evidence.observation': '▲ 观测',
  'evidence.observationTitle': '观测记录——系统记录的事件或测量',
  'evidence.record': '· 记录',
  'evidence.noMatch': '没有匹配此过滤条件的记录。',
  'evidence.noRecords': '本次评估无证据记录。',
  'evidence.empty': '暂无评估——首次评估运行后此处会出现证据。',
  'evidence.thRecord': '记录',
  'evidence.thClaim': '声明',
  'evidence.thCitedBy': '被引用于',
  'evidence.citedByFinding': '发现：{title}',
  'evidence.citedByService': '服务：{name}（{id}）',
  'evidence.citedByAsset': '资产：{name}',
  'kind.inventory_import': '清单导入',
  'kind.technician_entry': '技师录入',
  'kind.oem_doc': 'OEM 文档',
  'kind.alarm': '告警',
  'kind.work_order': '工单',
  'kind.sensor': '传感器',

  // --- 工单页 ---
  'workorders.title': '工单 · InsmartFix',
  'workorders.note':
    '影子模式生命周期已在后端上线：草稿 → 待确认 → 已确认 → 进行中，状态转换规则强制执行，且需要具名的人工确认。工单通过 API 创建与读取；此页面尚未创建或列出工单——界面接入是下一步。影子模式下没有任何环节执行，本产品对设备拥有零控制权限：工单是由人确认的提案。',
  'workorders.constraintsTitle': '工单作为开工条件携带的约束',
  'workorders.constraintsNote':
    '来自最新评估——任何维护工单开工前必须满足的冗余条件（当约束不再满足时，RDS S-5.1 暂停工单）。',
  'workorders.spofTitle': '单点故障',
  'workorders.thWhySpof': '为何是单点故障',
  'workorders.thRisksTo': '威胁的服务',
  'workorders.noSpofs': '当前评估中没有单点故障。',
  'workorders.noToleranceTitle': '首个故障之外无容忍能力的服务',
  'workorders.thFirstFault': '首故障',
  'workorders.thMargin': '首故障之外的裕度',
  'workorders.interrupts': '会中断服务',
  'workorders.furtherFaults': '还可容忍 {n} 个故障',
  'workorders.noneRemaining': '为零',
  'workorders.unavailable':
    '此页面尚未渲染（绝不模拟）：草拟工单、审批流、InsmartFix 状态列、带重模拟的暂停-恢复横幅，以及结构化关闭（发现码、备件、实际 MTTR）。生命周期 API 已上线；界面接入是下一步，InsmartFix 集成随 R2/R3 到来。',
}

const catalogs = { en, zh } satisfies Record<Lang, Record<MessageKey, string>>

export type Vars = Record<string, string | number>

function translate(lang: Lang, key: MessageKey, vars?: Vars): string {
  const template = catalogs[lang][key] ?? catalogs.en[key]
  if (vars === undefined) return template
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = vars[name]
    return value === undefined ? match : String(value)
  })
}

interface LanguageContextValue {
  lang: Lang
  setLang: (lang: Lang) => void
  t: (key: MessageKey, vars?: Vars) => string
}

const STORAGE_KEY = 'uptimetwin.lang'
const LanguageContext = createContext<LanguageContextValue | null>(null)

function initialLang(): Lang {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'zh' ? 'zh' : 'en'
  } catch {
    return 'en'
  }
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang)
  const value = useMemo<LanguageContextValue>(
    () => ({
      lang,
      setLang: (next) => {
        setLangState(next)
        try {
          localStorage.setItem(STORAGE_KEY, next)
        } catch {
          // Private-browsing storage may reject writes; language still
          // applies for this session.
        }
      },
      t: (key, vars) => translate(lang, key, vars),
    }),
    [lang],
  )
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>
}

export function useLang(): LanguageContextValue {
  const context = useContext(LanguageContext)
  if (context === null) {
    throw new Error('useLang must be used inside LanguageProvider')
  }
  return context
}
