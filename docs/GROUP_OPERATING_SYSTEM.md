# JD Group Operating System

## Purpose and legal boundary

This is the internal operating model for JD Web Studios and its product division, Blinxot. “JD Group” is an internal umbrella/workspace name for management and reporting; this document does not assert that a separate legal entity has been incorporated. Use the legal business name and tax details actually registered, if/when applicable, on contracts, invoices and statutory filings.

## Organization model

- **Founder / Group CEO:** final authority for strategy, material spending, contracts, public statements, production releases and access to sensitive data.
- **Group Headquarters:** shared governance, operations, finance, technology standards, brand, revenue strategy, people and compliance coordination.
- **JD Web Studios Agency:** client acquisition, discovery, proposals, design, website/software delivery, SEO/marketing services, maintenance and support.
- **Blinxot:** independent SaaS product management, engineering, quality, infrastructure, product growth and customer success.

The agency and Blinxot maintain separate customer contexts, product roadmaps, project queues and financial reporting. Shared services may provide support but must not merge customer data or imply that one division's revenue belongs to the other.

## Authority and approval matrix

| Activity | Responsible | Approval |
|---|---|---|
| Routine task execution within an approved scope | Assigned worker | Department lead / reviewer |
| New project scope or client commitment | Agency Director | Founder for material commitments |
| Product roadmap and release scope | Blinxot Product Director | Founder for strategic changes |
| Spending, subscriptions or paid tools | Requesting department | Founder; finance records it |
| Client-facing email, proposal or message | Sales / Client Services | Founder until delegated in writing |
| Public website or social publication | Marketing | Founder until delegated in writing |
| Production deployment or database migration | Engineering / CTO | Founder approval and verified backup |
| Access to customer, financial or credential data | System owner | Founder approval and least-privilege review |
| Contracts, legal claims or compliance representations | Relevant lead | Founder and qualified professional review where needed |

AI tools must not independently spend money, send external communications, publish content, change production data, deploy code, issue refunds, approve contracts or grant access.

## Department responsibilities

### Headquarters

- **Executive Office:** vision, quarterly priorities, strategic decisions and escalation.
- **Operations:** operating cadence, SOPs, task ownership, deadlines, blockers and cross-division coordination.
- **Technology:** architecture standards, security, infrastructure, backups, release process and technical risk.
- **Finance:** cash position, income, expenses, receivables, payables, budgets and monthly close. Use source transactions; never infer revenue.
- **Marketing:** parent brand, content standards, campaigns and analytics.
- **Revenue:** pipeline standards, qualification, sales targets, partnerships and conversion analysis.
- **People & Compliance:** recruitment, onboarding, role descriptions, records, contracts and compliance calendar. Obtain professional advice for legal/tax matters.

### JD Web Studios Agency

- **Sales & Business Development:** prospect research, qualification, outreach drafts, follow-ups, meetings, proposals and conversion tracking.
- **Client Services:** discovery, requirements, communication, onboarding, expectation management and account health.
- **Project Delivery:** project plans, milestones, workload, deadlines, handoffs and client acceptance.
- **Development:** websites, web apps, APIs, integrations, maintainability and technical documentation.
- **Design:** research, user journeys, wireframes, UI systems, accessibility and brand assets.
- **Marketing & SEO:** technical SEO, on-page work, content, local search, social channels and reporting.
- **Support & Maintenance:** support triage, maintenance schedules, incident communication and issue closure.

### Blinxot

- **Product Management:** roadmap, user research, requirements, prioritization, acceptance criteria and release notes.
- **Engineering:** frontend, backend, database, integrations, code review and technical documentation.
- **Infrastructure & Security:** deployment, monitoring, backups, secrets management, access control and incident response.
- **Quality Assurance:** regression tests, critical workflow tests, defect triage and release acceptance.
- **Growth & Marketing:** positioning, acquisition experiments, onboarding conversion, partnerships and product education.
- **Customer Success:** user onboarding, support, adoption, feedback and retention analysis.

## AI workforce registry

AI roles are job definitions and controlled tool assignments, not a claim that autonomous agents or human employees are already active. Each AI worker must have:

1. A named role and one accountable human owner.
2. A written scope and approved knowledge sources.
3. Least-privilege access to files, connectors and systems.
4. Explicit allowed and prohibited actions.
5. A review requirement for consequential output.
6. A task log with evidence, status, blockers and next steps.

### Coordinator and executive office

- **ChatGPT Group Chief of Staff:** coordinates requests, maintains task context, prepares reports and escalates decisions.
- **Strategy Analyst:** evaluates options and prepares evidence-backed recommendations.
- **Operations Assistant:** drafts SOPs, tracks task status and identifies blockers.
- **Research Director:** performs sourced market, competitor and vendor research.

### Agency AI roles

- **Lead Researcher:** builds verified prospect lists from public business information.
- **Sales Assistant:** drafts tailored outreach and follow-ups; does not send without approval.
- **Proposal Writer:** drafts scopes, assumptions, deliverables and exclusions.
- **Client Support Assistant:** drafts support replies from approved documentation.
- **Web Development Assistant:** proposes and implements code changes in reviewed branches.
- **SEO Analyst:** audits crawlability, metadata, content and search performance.
- **Marketing Assistant:** prepares campaign plans and content drafts.
- **QA Assistant:** creates test plans and documents reproducible defects.

### Blinxot AI roles

- **Product Manager Assistant:** converts feedback into requirements and acceptance criteria.
- **Software Architect Assistant:** reviews design trade-offs and integration boundaries.
- **Coding Assistant:** assists with scoped code changes and tests.
- **Database Analyst:** reviews schema, query plans and migration safety.
- **QA Engineer Assistant:** builds regression coverage and release checklists.
- **Security Reviewer:** checks common risks and flags issues for human review.
- **Growth Analyst:** analyzes approved aggregate product metrics.
- **Customer Support Assistant:** drafts user guidance from verified product documentation.

### Shared administration AI roles

- **Finance Analyst:** categorizes supplied transactions and prepares reconciliation questions; cannot approve payments.
- **HR Assistant:** drafts role descriptions, interview rubrics and onboarding checklists.
- **Legal Research Assistant:** finds and summarizes authoritative material; cannot give final legal advice or sign agreements.
- **Project Coordinator:** turns approved plans into task lists and status reports.
- **Data Analyst:** reports from approved source data with definitions and caveats.
- **Documentation Manager:** maintains versioned SOPs, changelogs and decision records.

### Growth and communications AI roles

- **Content Creator:** drafts website and social content.
- **Social Media Manager:** plans content calendars and engagement reports; publication requires approval.
- **Partnership Researcher:** identifies relevant partners and prepares introductions.
- **Performance Analyst:** evaluates funnel, campaign and conversion data.

### Model allocation

- **ChatGPT:** primary coordinator, planning, research, task decomposition, reporting and operational support.
- **Claude:** secondary engineering assistant for codebase analysis, implementation proposals and document/code review.
- **Other tools:** use only when a specific capability materially improves the task; record the tool and data shared.
- **Founder:** accountable owner for decisions, external relationships, approvals and final acceptance.

## Standard task record

Every task must contain: title, division, department, owner, reviewer, priority, due date, acceptance criteria, status, links/files, blockers, risk level and completion evidence.

Allowed statuses: `backlog`, `assigned`, `in_progress`, `review`, `approved`, `completed`, `blocked`, `cancelled`.

A task is not complete because an AI says it is complete. The reviewer checks the deliverable and evidence, then marks it approved/completed.

## Reporting cadence

- **Daily:** each active worker reports completed work, work in progress, blockers and next action. Sales reports new prospects, outreach, replies, meetings and proposals.
- **Weekly:** division leads report delivery, customer issues, product health, sales pipeline, revenue collected, expenses and next week's priorities.
- **Monthly:** CEO/COO review goals, cash position, actual revenue, expenses, receivables, customer outcomes, security risks and hiring readiness.

### KPI definitions

- **Prospects contacted:** unique qualified businesses actually contacted during the period.
- **Replies:** human responses received, excluding automated acknowledgements.
- **Meetings booked:** confirmed meetings, not tentative invitations.
- **Clients acquired:** clients with an accepted agreement or paid first invoice, according to the company's chosen accounting process.
- **Revenue collected:** payments actually received and recorded, not proposals or unpaid invoices.
- **Active Blinxot users/businesses:** define by a recorded activity window and apply the same definition each reporting period.
- **Paid conversion:** paid accounts divided by the clearly defined eligible cohort; do not mix cumulative and monthly cohorts.

## Implementation notes

Migration `008_group_management.sql` adds the organization, business-unit, department, position, workforce, AI assignment, reporting, goal, approval and department-report data structures. It seeds the organization chart and planned positions only. It does not create real employee accounts, AI agents, approval screens, dashboards, API endpoints or live integrations by itself.

The current central-admin and API must be extended with permission-checked endpoints and UI before these records can be managed through the browser. The migration is additive and should be tested on a copy of the database before production. Do not apply it to production until a verified backup and migration review are complete.

The public website remains a separate app. Its content should describe only current services and products, link to Blinxot's dedicated site, and avoid claims about staff count, company registration, customers, certifications or product capabilities that have not been verified.

## V2 operating controls

### AI assignment lifecycle
AI workforce profiles can receive assignment records with an instruction version, allowed actions and restricted actions. New assignments are `planned`. A founder-authorized status change can mark an assignment active, paused or retired. This is an administrative record only: it does not provision credentials, connect a model provider, execute tools or launch an autonomous agent. External actions remain subject to separate authorization.

### Strategic goals
Goals can be recorded with an owner, division, department, metric, target, current value, start date, due date and lifecycle status. Updates are audited. A goal record is not proof that its metric has been achieved; values must be supported by business records.

### Approval register
Approval requests record the category, title, details, optional amount, requester, decision and decision note. Categories include spending, external communication, publication, production deployment, data access, contracts and strategy. Approval records do not themselves spend money, publish content, deploy software or grant access. The actual action must be performed separately with its own checks and audit trail.

### V2 access model
The current group-management permissions are granted to the founder role by migration 008. Do not grant these permissions to other roles until division scoping and role-specific authorization have been reviewed and tested.
