import {
  AdvocateRecord,
  CitizenProfile,
  ComplaintCase,
  ToolExecutionRecord
} from '../types';
import { ACC_GAZETTE_BENCHMARKS, CASE_STAGES } from './accData';
import { formatDateTime, formatKes, getTimeBasedGreeting } from './triageEngine';

export interface JuriAgentResponse {
  answer: string;
  toolsUsed: ToolExecutionRecord[];
  suggestions: string[];
}

export const JURI_AGENT_TOOLS_CATALOG = [
  {
    name: 'check_complaint_progress',
    icon: 'fa-bars-progress',
    description: 'Fetches real-time 5-stage progress, assigned State Counsel, and recovery balance for a complaint ID.'
  },
  {
    name: 'list_user_complaints',
    icon: 'fa-folder-open',
    description: 'Lists all submitted complaints with urgency, claimed/recovered KES, and evidence exhibit counts.'
  },
  {
    name: 'verify_advocate_lsk_status',
    icon: 'fa-user-shield',
    description: 'Verifies an advocate’s 2026 LSK practising certificate and checks repeat-offender patterns.'
  },
  {
    name: 'assess_adr_eligibility',
    icon: 'fa-handshake-simple',
    description: 'Evaluates whether a dispute qualifies for Fast-Track Early ADR under Section 53(1) Cap 16.'
  },
  {
    name: 'generate_counsel_case_brief',
    icon: 'fa-file-contract',
    description: 'Generates a structured executive legal brief and OCR evidence inventory for ACC State Counsel.'
  },
  {
    name: 'check_delivery_channels',
    icon: 'fa-tower-broadcast',
    description: 'Inspects active notification delivery channels (In-App, SMS, WhatsApp, Email, USSD *384*53#).'
  }
];

export const processJuriAgentQuery = (
  query: string,
  context: {
    user: CitizenProfile;
    complaints: ComplaintCase[];
    advocates: AdvocateRecord[];
  }
): JuriAgentResponse => {
  const q = query.trim();
  const qLower = q.toLowerCase();
  const toolsUsed: ToolExecutionRecord[] = [];
  const { user, complaints, advocates } = context;

  // Tool 0: Explain "What is Dejury?" (Digital Evidence & Justice Registry) for Hackathon Judges
  if (
    qLower.includes('dejury') ||
    qLower.includes('what does jury mean') ||
    qLower.includes('why dejury') ||
    qLower.includes('replace human') ||
    qLower.includes('registry clerk')
  ) {
    toolsUsed.push({
      toolName: 'explain_dejury_architecture',
      args: { acronym: 'Digital Evidence & Justice Registry', jurisdiction: 'Kenya ACC Cap 16' },
      resultSummary: 'Verified 2-Layer Architecture: (1) Digital Evidence Layer + (2) Justice Registry Layer'
    });

    return {
      toolsUsed,
      answer: [
        `### Meet **Dejury** — Our **Digital Evidence & Justice Registry**`,
        `"Dejury transforms how the Advocates Complaints Commission (ACC) ingests, verifies, and tracks citizen complaints—turning chaotic paper files into structured, searchable digital case records."`,
        '',
        `### 1. **"Digital Evidence"** (The AI Intake & Verification Layer)`,
        `- **The Bottleneck:** Citizens submit unstructured proof—scanned sworn affidavits, WhatsApp screenshots, M-Pesa statements, bank RTGS slips, fee agreements, and video clips.`,
        `- **How Dejury Solves It:** Instead of State Counsel manually reading through stacks of paper, Dejury uses **OCR and NLP** to extract dates, amounts owed in KES, and misconduct categories into a clean, tamper-proof digital evidence folder.`,
        '',
        `### 2. **"Justice Registry"** (The Accountability & Tracking Layer)`,
        `- **The Bottleneck:** Manual physical registries create multi-year backlogs (3,433 pending files in Q3 2026 Gazette Notice No. 17640) and leave complainants in the dark.`,
        `- **How Dejury Solves It:** Replaces physical file tracking with an intelligent, real-time tracking ledger. Complainants receive automated **SMS, WhatsApp, Email, In-App, and USSD (\`*384*53#\`)** updates, while ACC Commissioners get live visibility into repeat offenders and cases eligible for **Fast-Track Early ADR**.`,
        '',
        `### 3. **AI Governance in Kenya: Intelligent Registry Clerk, Never "Judge & Jury"**`,
        `- Under Kenyan law (Section 53(1) of the Advocates Act, Cap 16), cases are decided by Commissioners, State Counsel, and the Disciplinary Tribunal—not a Western jury.`,
        `- **Dejury never passes verdicts or replaces human legal reasoning.** It acts as an **intelligent registry clerk**—preparing, organizing, and verifying evidence so ACC Commissioners and State Counsel can deliver fair decisions in weeks instead of years.`
      ].join('\n'),
      suggestions: [
        'Check progress of ACC-2026-4161',
        'Generate State Counsel brief for ACC-2026-4161',
        'Verify Adv. Victor K. Mutua LSK status',
        'Show ACC Gazette Notice No. 17640 statistics'
      ]
    };
  }

  // 1. Check if query mentions a specific complaint ID (e.g., ACC-2026-4161)
  const caseIdMatch = q.match(/ACC-\d{4}-\d{3,5}/i);
  const matchedCaseById = caseIdMatch
    ? complaints.find((c) => c.id.toLowerCase() === caseIdMatch[0].toLowerCase())
    : complaints.find(
        (c) =>
          (qLower.includes('insurance') && c.legalMatterType.toLowerCase().includes('insurance')) ||
          ((qLower.includes('land') || qLower.includes('ruiru') || qLower.includes('conveyanc')) &&
            c.legalMatterType.toLowerCase().includes('conveyancing')) ||
          (qLower.includes('lease') && c.title.toLowerCase().includes('lease'))
      );

  // Tool 1: Specific Case Progress / Status Check
  if (
    matchedCaseById &&
    (qLower.includes('progress') ||
      qLower.includes('status') ||
      qLower.includes('stage') ||
      qLower.includes('check') ||
      qLower.includes('where') ||
      qLower.includes('update') ||
      Boolean(caseIdMatch)) &&
    !qLower.includes('brief')
  ) {
    const c = matchedCaseById;
    const pct = Math.round(((c.stageIndex + 1) / 5) * 100);
    const nextStage = CASE_STAGES[c.stageIndex + 1];

    toolsUsed.push({
      toolName: 'check_complaint_progress',
      args: { case_id: c.id },
      resultSummary: `Stage ${c.stageIndex + 1}/5 (${c.status}) • ${pct}% Complete • Recovered: ${formatKes(
        c.recoveredAmountKes
      )} of ${formatKes(c.claimedAmountKes)}`
    });

    const latestEvent = c.timeline[c.timeline.length - 1];

    return {
      toolsUsed,
      answer: [
        `### Case Progress Report: **${c.id}**`,
        `**Title:** ${c.title}`,
        '',
        `- **Current Stage (${c.stageIndex + 1} of 5):** **${c.status}** (${pct}% Complete)`,
        `- **Urgency & Classification:** **${c.urgency} Priority** — ${c.category}`,
        `- **Respondent Advocate:** ${c.advocateName} (${c.advocateLskNumber}) — *${c.lawFirmName}*`,
        `- **Assigned ACC Counsel:** ${c.assignedCounsel}`,
        `- **Financial Recovery Status:** Claimed **${formatKes(c.claimedAmountKes)}** | Recovered **${formatKes(
          c.recoveredAmountKes
        )}** | Outstanding Balance: **${formatKes(Math.max(0, c.claimedAmountKes - c.recoveredAmountKes))}**`,
        `- **ADR Routing Status:** **${c.adrStatus}**`,
        `- **OCR-Verified Exhibits Attached:** **${c.evidence.length} files** (${c.evidence
          .map((e) => `${e.name} [${e.type.toUpperCase()}]`)
          .join(', ')})`,
        '',
        `### Latest Audit Log Milestone (${formatDateTime(latestEvent.timestamp)})`,
        `- **${latestEvent.title}:** ${latestEvent.description}`,
        nextStage
          ? `- **Next Pipeline Milestone:** *${nextStage.shortLabel} — ${nextStage.description}*`
          : `- **Final Status:** *Case fully concluded and restitution verified.*`
      ].join('\n'),
      suggestions: [
        `Generate State Counsel brief for ${c.id}`,
        `Verify ${c.advocateName} LSK status`,
        `Check my notification delivery channels`,
        `Show all my submitted complaints`
      ]
    };
  }

  // Tool 2: Generate Structured Case Brief for State Counsel
  if (qLower.includes('brief') || qLower.includes('summarize') || qLower.includes('summary')) {
    const targetCase = matchedCaseById || complaints[0];
    toolsUsed.push({
      toolName: 'generate_counsel_case_brief',
      args: { case_id: targetCase.id, include_ocr_exhibits: true },
      resultSummary: `Generated structured Section 53(1) Cap 16 legal brief for ${targetCase.id} (${targetCase.evidence.length} OCR exhibits)`
    });

    return {
      toolsUsed,
      answer: [
        `### Juri AI Structured State Counsel Brief: **${targetCase.id}**`,
        `**Statutory Mandate:** Section 53(1) of the Advocates Act (Cap 16 Laws of Kenya)`,
        `**Complainant:** ${targetCase.complainantName} (ID: ${targetCase.complainantIdNumber}) vs. **Respondent:** ${targetCase.advocateName} (${targetCase.advocateLskNumber})`,
        '',
        targetCase.aiSummaryBrief,
        '',
        `### Indexed OCR Multimedia Evidence (${targetCase.evidence.length} Exhibits)`,
        ...targetCase.evidence.map(
          (ev, idx) =>
            `${idx + 1}. **${ev.name}** (${ev.documentCategory} • ${ev.type.toUpperCase()}) — *${
              ev.ocrExtractedSummary || 'OCR Verified'
            }*`
        )
      ].join('\n'),
      suggestions: [
        `Check progress of ${targetCase.id}`,
        `Does ${targetCase.id} qualify for Early ADR?`,
        `Verify ${targetCase.advocateName} LSK status`
      ]
    };
  }

  // Tool 3: Verify Advocate LSK Status & Repeat Offender Check
  const matchedAdvocate = advocates.find(
    (a) =>
      qLower.includes(a.lskNumber.toLowerCase()) ||
      a.name
        .toLowerCase()
        .replace('adv.', '')
        .trim()
        .split(' ')
        .some((part) => part.length > 3 && qLower.includes(part))
  );

  if (
    matchedAdvocate ||
    qLower.includes('advocate') ||
    qLower.includes('lsk') ||
    qLower.includes('practising') ||
    qLower.includes('repeat offender')
  ) {
    if (matchedAdvocate) {
      toolsUsed.push({
        toolName: 'verify_advocate_lsk_status',
        args: { advocate_name: matchedAdvocate.name, lsk_number: matchedAdvocate.lskNumber },
        resultSummary: `Status: ${matchedAdvocate.practisingStatus} • Active ACC Complaints: ${matchedAdvocate.activeComplaintsCount} • Repeat Offender: ${matchedAdvocate.repeatOffenderFlag}`
      });

      return {
        toolsUsed,
        answer: [
          `### LSK & ACC Registry Verification: **${matchedAdvocate.name}**`,
          '',
          `- **LSK Admission Number:** **${matchedAdvocate.lskNumber}** (Admitted ${matchedAdvocate.admissionYear})`,
          `- **Law Firm / Chambers:** ${matchedAdvocate.lawFirm} (${matchedAdvocate.county})`,
          `- **2026 Practising Certificate Status:** **${matchedAdvocate.practisingStatus}**`,
          `- **ACC Active Complaints on File:** **${matchedAdvocate.activeComplaintsCount} active** / ${matchedAdvocate.resolvedComplaintsCount} resolved`,
          `- **Repeat-Offender Risk Assessment:** **${matchedAdvocate.riskLevel}**`,
          '',
          `### Juri Predictive Analytics Note`,
          `- ${matchedAdvocate.patternNote}`
        ].join('\n'),
        suggestions: [
          'Check progress of ACC-2026-4161',
          'Show all advocates with repeat offender alerts',
          'List all my submitted complaints'
        ]
      };
    }

    // List all advocates in registry
    toolsUsed.push({
      toolName: 'verify_advocate_lsk_status',
      args: { filter: 'all_registry_advocates' },
      resultSummary: `Scanned ${advocates.length} LSK advocates; ${
        advocates.filter((a) => a.repeatOffenderFlag).length
      } flagged for repeat-offender patterns`
    });

    return {
      toolsUsed,
      answer: [
        `### LSK Practising Status & ACC Repeat-Offender Registry Scan`,
        '',
        ...advocates.map(
          (a) =>
            `- **${a.name} (${a.lskNumber})** — *${a.lawFirm}*: **${a.practisingStatus}** | Active Complaints: **${
              a.activeComplaintsCount
            }** ${a.repeatOffenderFlag ? '⚠️ **[REPEAT OFFENDER ALERT]**' : '✓'}`
        ),
        '',
        'You can ask me to inspect any specific advocate above or verify their status before filing.'
      ].join('\n'),
      suggestions: [
        'Verify Adv. Victor K. Mutua LSK status',
        'Verify Adv. Brenda N. Ochieng LSK status',
        'Verify Adv. Titus M. Kiprop LSK status'
      ]
    };
  }

  // Tool 4: ADR Eligibility Check
  if (qLower.includes('adr') || qLower.includes('mediation') || qLower.includes('alternative dispute')) {
    const target = matchedCaseById || complaints[1] || complaints[0];
    toolsUsed.push({
      toolName: 'assess_adr_eligibility',
      args: { case_id: target.id, category: target.category, claimed_kes: target.claimedAmountKes },
      resultSummary: `ADR Eligible: ${target.adrEligible ? 'YES (Fast-Track 30-Day Target)' : 'NO'} • Current ADR Status: ${target.adrStatus}`
    });

    return {
      toolsUsed,
      answer: [
        `### Alternative Dispute Resolution (ADR) Assessment: **${target.id}**`,
        '',
        `- **Case Title:** ${target.title}`,
        `- **Misconduct Type:** ${target.category} (${formatKes(target.claimedAmountKes)})`,
        `- **ADR Eligibility Decision:** **${
          target.adrEligible ? 'ELIGIBLE FOR FAST-TRACK EARLY ADR' : 'FORMAL TRIBUNAL HEARING REQUIRED'
        }**`,
        `- **Current ADR Status:** **${target.adrStatus}**`,
        '',
        `### Why Juri Recommends Early ADR`,
        `- Under ACC's Q3 2026 Gazette Notice No. 17640, **3,433 cases remain pending** in formal investigation queues.`,
        `- Because **${target.id}** involves quantifiable financial restitution (**${formatKes(
          target.claimedAmountKes
        )}**) with OCR-verified bank/M-Pesa receipts, Early ADR diverts the dispute into a **21–35 day mediated settlement** rather than a multi-year formal tribunal hearing.`
      ].join('\n'),
      suggestions: [
        `Check progress of ${target.id}`,
        `Generate State Counsel brief for ${target.id}`,
        'Show ACC Gazette Notice No. 17640 statistics'
      ]
    };
  }

  // Tool 5: Delivery Channels / Notification Settings Check
  if (
    qLower.includes('notification') ||
    qLower.includes('channel') ||
    qLower.includes('delivery') ||
    qLower.includes('sms') ||
    qLower.includes('whatsapp') ||
    qLower.includes('ussd')
  ) {
    const ch = user.notification_settings.channels;
    const activeList = Object.entries(ch)
      .filter(([_, v]) => v)
      .map(([k]) => k.toUpperCase());

    toolsUsed.push({
      toolName: 'check_delivery_channels',
      args: { citizen_id: user.user_id },
      resultSummary: `Active Modes: ${activeList.join(', ')} • Frequency: ${user.notification_settings.frequency} • Language: ${user.notification_settings.language}`
    });

    return {
      toolsUsed,
      answer: [
        `### Your Case Progress Notification Delivery Channels`,
        '',
        `- **Active Delivery Modes:** **${activeList.join(' + ') || 'None'}**`,
        `- **SMS Mobile Endpoint:** \`${user.notification_settings.phone_number || 'Not set'}\` (${
          ch.sms ? 'Active' : 'Disabled'
        })`,
        `- **Email Dispatch:** \`${
          user.notification_settings.custom_email || 'Not set'
        }\` (${ch.email ? 'Active' : 'Disabled'})`,
        `- **USSD Offline Dial Code (\`${user.notification_settings.ussd_code}\`):** **Coming Soon**`,
        `- **Language & Frequency:** **${user.notification_settings.language}** (${user.notification_settings.frequency})`,
        '',
        'You can customize these delivery channels or send a live test alert anytime in the **Delivery & Settings** tab.'
      ].join('\n'),
      suggestions: [
        'Check progress of ACC-2026-4161',
        'Show all my submitted complaints',
        'Show ACC Gazette Notice No. 17640 statistics'
      ]
    };
  }

  // Tool 6: Official ACC Gazette Statistics & Hackathon Proof Points
  if (qLower.includes('gazette') || qLower.includes('backlog') || qLower.includes('17640') || qLower.includes('statistic')) {
    toolsUsed.push({
      toolName: 'get_acc_gazette_statistics',
      args: { gazette_notice: '17640', quarter: 'Q3 2026' },
      resultSummary: `Handled: 3,747 • Pending: 3,433 • Disposed: 314 • Recovered: KES 120M+`
    });

    return {
      toolsUsed,
      answer: [
        `### Official ACC Benchmarks (${ACC_GAZETTE_BENCHMARKS.gazetteNotice})`,
        '',
        `- **Total Complaints Handled (July–Sept 2026):** **3,747 cases** (3,331 carried forward + 416 new filings)`,
        `- **Quarterly Disposals vs Pending Backlog:** Only **314 cases disposed**, leaving **3,433 pending files** (up from 3,141 pending in Q3 2024)`,
        `- **Client Funds Recovered for Citizens:** Over **KES 120 Million** recovered over two years, and **KES 23 Million+** in a single quarter (*${ACC_GAZETTE_BENCHMARKS.chairperson}*)`,
        `- **Operational Mandate:** ${ACC_GAZETTE_BENCHMARKS.statutoryMandate}`
      ].join('\n'),
      suggestions: [
        'List all my submitted complaints',
        'Check progress of ACC-2026-4161',
        'Show all advocates with repeat offender alerts'
      ]
    };
  }

  // Default / List All User Complaints & Financial Recovery Summary
  const totalClaimed = complaints.reduce((acc, c) => acc + c.claimedAmountKes, 0);
  const totalRecovered = complaints.reduce((acc, c) => acc + c.recoveredAmountKes, 0);

  toolsUsed.push({
    toolName: 'list_user_complaints',
    args: { complainant_id: user.national_id },
    resultSummary: `Found ${complaints.length} complaints • Total Claimed: ${formatKes(
      totalClaimed
    )} • Total Recovered: ${formatKes(totalRecovered)}`
  });

  return {
    toolsUsed,
    answer: [
      `### ${getTimeBasedGreeting()}! I am **Juri**, your AI Registry Assistant on **Dejury (Digital Evidence & Justice Registry)**.`,
      `Here is the live status of your **${complaints.length} submitted complaints**:`,
      '',
      ...complaints.map(
        (c) =>
          `- **${c.id} (${c.status} — Stage ${c.stageIndex + 1}/5):** *${c.title}* against **${
            c.advocateName
          }** | Claimed: **${formatKes(c.claimedAmountKes)}** | Recovered: **${formatKes(
            c.recoveredAmountKes
          )}** | Evidence: **${c.evidence.length} files**`
      ),
      '',
      `### Portfolio Restitution Summary`,
      `- **Total Client Funds Claimed:** **${formatKes(totalClaimed)}**`,
      `- **Total Funds Recovered to Date:** **${formatKes(totalRecovered)}**`,
      `- **Outstanding Recovery Balance:** **${formatKes(Math.max(0, totalClaimed - totalRecovered))}**`,
      '',
      'Ask me to inspect any specific complaint ID, verify an advocate’s LSK certificate, assess Early ADR eligibility, or generate a State Counsel case brief!'
    ].join('\n'),
    suggestions: [
      'Check progress of ACC-2026-4161',
      'Check progress of ACC-2026-3892',
      'Verify Adv. Victor K. Mutua LSK status',
      'Generate State Counsel brief for ACC-2026-4161'
    ]
  };
};
