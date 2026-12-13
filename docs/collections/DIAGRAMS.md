# Collections Module — Visual Build Plan

_Companion to `docs/collections/PLAN.md`. Four diagrams were requested: a DAG, a process flow,
a "random forest flow," and a "neural network if applicable." There is no actual machine-learning
model anywhere in this system — it's a reminders/accountability workflow, not a prediction
problem — so the last two are rendered as their closest useful equivalents: a **branching
decision-tree diagram** (same shape as one tree inside a random forest) for the escalation
logic, and a **network/graph diagram** for how the system's parts connect, in place of a neural
network's node-and-edge structure. Flagging that interpretation here so it's not mistaken for an
actual ML component later._

---

## 1. Build DAG — implementation sequence and dependencies

```mermaid
graph TD
    A[Confirm Forge OS identities:<br/>Sanjay + Accounts/ssupsande emp codes] --> D[Design collections_* schema]
    B[Agree escalation ladder rules] --> D
    C[Agree scoring formula] --> D
    D --> E[Write migration<br/>collections_customers / collections_tasks / collections_outcomes]
    E --> F[Review migration with Yash<br/>no live deploy without go-ahead]
    F --> G[Deploy schema to Forge OS Supabase]
    G --> H[Build task-assignment logic<br/>reuse AssignedTask pattern + single-owner lock]
    H --> I[Build daily reminder edge function<br/>reuse accounts-advance-recovery-reminder pattern]
    I --> J[Wire native push delivery<br/>reuse lib/notifications.ts FCM-direct]
    H --> K[Build per-person call-list screen<br/>reuse NeedsYourCallReview pattern]
    I --> L[Build escalation job<br/>unactioned task -> reassign / notify owner]
    E --> M[Build outcome-capture form<br/>mandatory on task close]
    M --> N[Build scoring view/function<br/>from collections_outcomes]
    N --> O[Build operational dashboard<br/>today's ticking board]
    N --> P[Build trend dashboard<br/>weekly overdue / compliance / speed graphs]
    K --> O
    L --> O
    J --> K

    classDef blocked fill:#fde2e2,stroke:#c0392b,color:#7a1f1f;
    classDef pending fill:#fff6da,stroke:#b8860b,color:#5c4700;
    class A,B,C blocked
    class F pending
```

Nodes A–C are the current blockers (§9 in PLAN.md). Nothing below D starts until those three
resolve and the schema is reviewed with Yash.

---

## 2. Process flow — daily operational workflow

```mermaid
flowchart TD
    S([Overdue customer appears<br/>AGING tab refresh]) --> T{Already has an<br/>open task?}
    T -- Yes --> U[No new task created<br/>existing owner keeps it]
    T -- No --> V[Create collections_task<br/>assign exactly one owner]
    V --> W[Push notification to owner<br/>+ badge count on home screen]
    W --> X[Owner opens call list<br/>NeedsYourCall-style screen]
    X --> Y{Owner calls customer<br/>within SLA window?}
    Y -- No, SLA breached --> Z[Escalation job fires]
    Z --> Z1[REASSIGN to next owner in ladder<br/>+ notify both old and new owner<br/>exact SLA timing: open item]
    Z1 --> X
    Y -- Yes --> AA[Owner logs mandatory outcome:<br/>reached / no-answer / promise-to-pay / dispute]
    AA --> AB[Task closed, outcome stored<br/>in collections_outcomes]
    AB --> AC[Scoring view updates<br/>for that person]
    AC --> AD[Operational dashboard<br/>shows tick for today]
    AC --> AE[Trend dashboard<br/>rolls into weekly graphs]
    AB --> AF{Promise-to-pay date<br/>passed, still unpaid?}
    AF -- Yes --> V
    AF -- No / paid --> AG([Cycle ends for this customer])
```

---

## 3. Decision-tree flow — escalation & routing logic

_(Interpreting "random forest flow": one representative decision tree — the actual rule a
single escalation decision follows, branch by branch.)_

```mermaid
flowchart TD
    R0{Is the account<br/>disputed?} -- Yes --> R1[Route to Disputed queue<br/>not a standard collections task]
    R0 -- No --> R2{Overdue amount<br/>above ESC_MIN_OVERDUE?}
    R2 -- No --> R3[No task created yet<br/>wait for next refresh]
    R2 -- Yes --> R4{Does an open task<br/>already exist for this customer?}
    R4 -- Yes --> R5{Is it past its<br/>SLA window?}
    R4 -- No --> R6[Assign to current owner<br/>Kajal / Sanjay / Accounts]
    R5 -- No --> R7[Leave with current owner]
    R5 -- Yes --> R8{Escalation level<br/>reached?}
    R8 -- Level 1 --> R9[REASSIGN to next person in rotation<br/>+ flag on dashboard]
    R8 -- Level 2 --> R10[REASSIGN to Accounts / manager]
    R8 -- Level 3 / final --> R11[Escalate to Owner Yash directly<br/>no further reassignment]
    R6 --> R12[Owner logs outcome]
    R12 --> R13{Promise-to-pay<br/>date passed & unpaid?}
    R13 -- Yes --> R4
    R13 -- No --> R14[Closed / monitoring]
```

Exact thresholds for Level 1/2/3 (how many hours or days at each stage) are an open item —
this tree shows the shape of the logic, not final numbers. Escalation behavior itself (reassign,
not just re-notify) was decided 14-Dec-2026 — see PLAN.md §4 row 10.

---

## 4. Network/architecture diagram

_(Interpreting "neural network": the system drawn as a connected graph of its real
components and data flows, not a prediction model.)_

```mermaid
graph LR
    subgraph Sheets["Google Sheets layer"]
        SRC[Accounts team sheet<br/>OVER DUE OUTSTANDING]
        ENG[VFPL Collections Engine<br/>Apps Script v4]
        SRC -->|daily refresh| ENG
    end

    subgraph ForgeOS["Forge OS (Supabase: odfwtdpvpfzdrznvurru)"]
        DB[(collections_customers<br/>collections_tasks<br/>collections_outcomes)]
        EF[Edge function:<br/>collections-reminder<br/>+ escalation job]
        PUSH[send-push-notification<br/>FCM-direct]
        APP[Forge OS mobile app<br/>per-role screens]
        SCORE[Scoring view/function]
        DASH1[Operational dashboard<br/>today's board]
        DASH2[Trend dashboard<br/>improvement graphs]
    end

    PEOPLE((Kajal / Sanjay /<br/>Accounts contact))
    OWNER((Yash — escalation<br/>final level))

    ENG -->|overdue + aging data<br/>sync job, TBD| DB
    DB --> EF
    EF --> PUSH
    PUSH --> APP
    APP --> PEOPLE
    PEOPLE -->|logs outcome| APP
    APP --> DB
    DB --> SCORE
    SCORE --> DASH1
    SCORE --> DASH2
    EF -->|SLA breach, level 3| OWNER
    DASH1 -.viewed by.-> OWNER
    DASH2 -.viewed by.-> OWNER
```

The one undesigned edge — **Collections Engine sheet → Forge OS `collections_customers`** —
is the data bridge not yet built. Options (not yet decided): a scheduled Apps Script push to a
Forge OS edge function, or Forge OS pulling from the Google Sheet on a timer. To be settled
when schema design starts (DAG node D).

---

## 5. Proposed — promise-to-pay confirmation & follow-up sequence

_(PLAN.md §12, raised 14-Dec-2026, not yet built. This is the deterministic half — §12 part
(a) — recommended for v1. The pattern-mapping half, §12 part (b), has no diagram because
there's nothing to draw yet: it needs months of real outcome data before a model is designed.)_

```mermaid
sequenceDiagram
    participant Owner as Kajal / Sanjay / Accounts
    participant Sys as Collections system
    participant Cust as Customer

    Owner->>Sys: Log outcome: "promise-to-pay, Thursday"
    Sys->>Cust: Auto thank-you / confirmation message (immediate)
    Note over Sys: Timer set for N days before<br/>promised date (N: open item)
    Sys->>Cust: Auto follow-up: "as per your commitment,<br/>awaiting confirmation of transfer"
    Note over Sys: On/after promised date
    Sys->>Owner: Verification task: "did Thursday's<br/>promise come in or not?"
    Owner->>Sys: Logs actual result: paid / not paid
    alt Paid
        Sys->>Sys: Close cycle for this customer
    else Not paid
        Sys->>Sys: Re-open as a new/escalated task<br/>(feeds back into DAG node H / escalation ladder)
    end
```

Open items this diagram depends on: the exact reminder-timing rule (N), and whether message
text is a fixed template or drafted per interaction (PLAN.md §9 item 8).
