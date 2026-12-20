export type Project = {
  slug: string;
  title: string;
  details: string;
  tags?: readonly string[];
  summary?: string;
  code?: { label: string; href: string };
  bullets: readonly string[];
};

function skill(line: string) {
  const match = /^([^:\n]+): ([^:\n]+)$/.exec(line);
  if (!match || match[1] !== match[1].trim() || match[2] !== match[2].trim()) {
    throw new Error("Invalid skill: expected label and content separated by ': '");
  }
  return { label: match[1], list: match[2] };
}

function repository(details: string, code: { label: string; href: string }) {
  const suffix = " · " + code.label;
  const prefix = details.slice(0, -suffix.length);
  if (!code.label.trim() || !details.endsWith(suffix) || !prefix ||
      prefix !== prefix.trim() || prefix.includes(code.label)) {
    throw new Error("Invalid project details: expected one trailing code link");
  }
  if (!/^https?:\/\/github\.com\/[\w-]+\/[\w.-]+$/.test(code.href)) {
    throw new Error("Invalid repository URL");
  }
  return { details: prefix + " · ", code };
}

function dated(line: string) {
  const split = line.lastIndexOf(" · ");
  const date = line.slice(split + 3);
  if (split < 1 || !/^[A-Z][a-z]{2} \d{4} – [A-Z][a-z]{2} \d{4}( \(expected\))?$/.test(date)) {
    throw new Error("Invalid timeline date");
  }
  return { detail: line.slice(0, split), date };
}

const poses = ["wave", "fan", "cheer", "salute", "sleepy"] as const;
const content = {
  nav: {
    brand: "Yanjie Wen",
    initials: "YW",
    crestLabel: "YW crest",
    links: [
      { id: "home", label: "Home", href: "/" },
      { id: "resume", label: "Resume", href: "/resume/" },
      { id: "harbour", label: "Harbour", href: "/harbour/" },
      { id: "contact", label: "Contact", href: "/contact/" },
    ],
  },
  quote: {
    text: "“I have done the State some service.”",
    attribution: "USS Enterprise (CV-6) · christening, 1936",
  },
  subtitles: {
    projects: "Problems I modeled, and what changed.",
    moreProjects: "Earlier work in simulation and machine learning.",
    experience: "Where I have worked.",
    education: "University of Toronto, twice.",
    skills: "The loadout.",
    offDuty: "The crew, and a small naval game.",
  },
  offDuty: {
    heading: "Off duty",
    crew: [
      ["captain", "Captain"], ["radar", "Radar"], ["navigator", "Navigator"],
      ["signals", "Signals"], ["engineer", "Engineer"], ["intel", "Intel"], ["cardinal", "Lookout"],
    ],
    description: "A small 4v4 battle on the same radar. Steer, fire, and sink the other fleet.",
  },
  chibi: {
    directory: "/chibi/",
    roles: {
      captain: { label: "Play an animation: captain", poses: ["wave", "cheer", "salute", "sleepy"] },
      radar: { label: "Play an animation: radar operator", poses },
      navigator: { label: "Play an animation: navigator", poses },
      signals: { label: "Play an animation: signals officer", poses },
      engineer: { label: "Play an animation: chief engineer", poses },
      intel: { label: "Play an animation: intelligence officer", poses },
      cardinal: { label: "Play an animation: cardinal lookout", poses },
      whale: { label: "Play an animation: whale", poses: ["wave", "cheer", "sleepy"] },
      carrier: { label: "Play an animation: toy carrier", poses: [] },
    },
    salute: "Aye aye!",
    bubbles: ["Ahoy!", "Aye aye!", "Hi there", "Contact!", "Full speed!", "On it!"],
    sleep: "zZ",
    symbols: ["♪", "♫", "♥", "★", "✦", "!"],
  },
  radar: { sunk: "SUNK" },
  resumePage: {
    title: "Resume | Yanjie (Stephen) Wen",
    heading: "Resume",
    badge: "CV",
    subtitle: "One page, updated December 2026.",
    pdf: "/Yanjie_Wen_Resume.pdf",
    preview: "/resume-preview.png",
    previewAlt: "Preview of Yanjie Wen's resume",
    download: "Download PDF",
    open: "Open in a new tab",
    looking: "Looking for",
    tools: "Work with",
  },
  contactPage: {
    title: "Contact | Yanjie (Stephen) Wen",
    heading: "Contact",
    badge: "RT",
    subtitle: "Radio room. Email is the fastest way to reach me.",
    kicker: "Primary channel",
    email: "wenyanjie1213@gmail.com",
    copy: "Copy address",
    mail: "Open in email app",
    success: "Address copied to your clipboard.",
    failure: "Address selected. Press Ctrl+C or ⌘C to copy.",
    lighthouse: "The lighthouse is flashing “HELLO” in Morse code.",
    word: "HELLO",
    signals: ["••••", "•", "•—••", "•—••", "———"],
    linkedin: "linkedin.com/in/yanjie-wen-0003b0353",
    github: "github.com/WYJ1213",
    resume: "One page, PDF",
    crew: "The signals officer keeps this channel open.",
  },
  harbourPage: {
    title: "Harbour | Yanjie (Stephen) Wen",
    heading: "Harbour",
    badge: "⚓",
    subtitle: "Off duty. A small naval skirmish on the same radar.",
    kicker: "CIC · Harbour",
    gameTitle: "Naval skirmish",
    status: "Four ships a side, about a minute a match.",
    launch: "Launch",
    crew: "The captain is at the helm. The lookout is waiting for a fight.",
  },
  notFound: {
    heading: "Page not found",
    home: "Back to home",
  },
  description: "Yanjie (Stephen) Wen, MEng Industrial Engineering at the University of Toronto. Simulation, optimization, forecasting and LLM evaluation projects.",
  hero: {
    name: "Yanjie (Stephen) Wen",
    degree: "MEng Industrial Engineering, University of Toronto (expected Feb 2027)",
    intro: "I build simulation models and decision policies, so far mostly for healthcare operations. Recently I designed the conversation layer of an LLM-based portfolio assistant and evaluated the full system.",
    search: "I am looking for full-time roles in data and business analytics, operations research and AI/ML, starting in 2027.",
    photo: "/headshot_800.jpg",
    ctas: [
      {
        id: "resume",
        label: "Resume",
        href: "/resume/"
      },
      {
        id: "linkedin",
        label: "LinkedIn",
        href: "https://linkedin.com/in/yanjie-wen-0003b0353"
      },
      {
        id: "github",
        label: "GitHub",
        href: "https://github.com/WYJ1213"
      },
      {
        id: "email",
        label: "Email",
        href: "/contact/"
      }
    ]
  },
  projects: {
    heading: "Projects",
    items: [
      {
        slug: "portfolio-assistant",
        title: "Conversational Portfolio Assistant",
        details: "Sep 2026 – Dec 2026 · University of Toronto",
        tags: [
          "LLM evaluation",
          "Python"
        ],
        summary: "A conversational assistant that helps Canadian-dollar investors build a stock-and-ETF portfolio. A language model gathers the client's information for the client to confirm, and a fixed Python pipeline then computes the portfolio and checks the resulting figures.",
        bullets: [
          "Led a six-person team and designed the LLM conversation layer that extracts each client's budget, timeline, constraints and risk tolerance, feeding a fixed Python pipeline that computes and checks the portfolio.",
          "Evaluated the assistant on 20 test clients per setting, where it correctly chose to recommend, clarify or decline for 20/20 vs. 6/20 with data only and 5/20 without tools. It passed 550/550 portfolio number checks.",
          "Designed an error-injection test with GPT-planted errors, confirming that the number checks caught all 5."
        ]
      },
      {
        slug: "appointment-scheduling",
        title: "Stochastic Appointment Scheduling",
        details: "Sep 2025 – Jun 2026 · University of Toronto, supervised by Prof. Vahid Sarhangian",
        tags: [
          "Simulation",
          "Optimization",
          "Healthcare operations",
          "Python"
        ],
        summary: "A comparison of three ways to book patients of different urgency into a clinic's limited daily capacity, weighing modeled cost, timeliness and utilization.",
        bullets: [
          "Compared a booking-limit rule, a simulation-based learning policy and an optimization-based policy for booking patients of different urgency in a Python clinic simulation, finding that none wins on every metric.",
          "Reproduced a published multi-priority scheduling policy in a separate benchmark, reaching 99.17% utilization vs. the published 99.05% over 10 runs of 20K simulated days each, with the first 5K as warm-up.",
          "In a reduced-scale simulation, the optimization-based policy cut the share of patients booked past their target wait from 98.5% to 12.6% and the modeled cost by an average of 65% vs. the booking-limit rule over 10 paired runs.",
          "Found the optimization-based policy leaned on overtime, using 69% of regular capacity vs. 99% under booking limits."
        ]
      },
      {
        slug: "forecasting-patient-volumes",
        title: "Forecasting Patient Volumes in Radiotherapy Pretreatment Workflow",
        details: "May 2024 – May 2025 · Princess Margaret Cancer Centre, supervised by Prof. Vahid Sarhangian",
        tags: [
          "Discrete-event simulation",
          "Forecasting",
          "Healthcare operations",
          "Python"
        ],
        summary: "A discrete-event simulation that forecasts daily patient volumes across five stages of radiotherapy care at Princess Margaret Cancer Centre.",
        bullets: [
          "Led a three-person team and built a simulation model to forecast patient volumes across five radiotherapy stages over 7- and 14-day windows to support staffing and equipment planning.",
          "Integrated teammates' Poisson regression of referral arrivals with resampled historical patient pathways in the Python discrete-event simulation to produce daily stage volumes.",
          "Validated the forecasts on held-out patient counts from Dec 2021 to Apr 2022, reaching a treatment-stage mean absolute percentage error of 1.41% for 7-day and 8.34% for 14-day forecasts."
        ]
      }
    ]
  },
  moreProjects: {
    heading: "More projects",
    items: [
      {
        slug: "sunnybrook-simulation",
        title: "Radiotherapy Process Simulation at Sunnybrook",
        details: "Sep 2024 – May 2025 · Sunnybrook Odette Cancer Centre, supervised by Prof. Dionne Aleman",
        bullets: [
          "Led a four-person team that worked with the centre on its 7-stage treatment workflow and built a discrete-event simulation using daily capacities and transition probabilities derived from 977K hospital task records.",
          "Simulated 1,000 days, identifying the clinical \"simulation\" stage as the bottleneck at 97% average server utilization while planning held the most patients at ~54 on average."
        ]
      },
      {
        slug: "waste-classification",
        title: "Waste Classification with CNNs and Transfer Learning",
        ...repository(
          "Jan 2024 – Apr 2024 · University of Toronto · Code on GitHub",
          {
            label: "Code on GitHub",
            href: "https://github.com/WYJ1213/APS360_2024_Winter_Project",
          },
        ),
        bullets: [
          "Proposed the overall project design for a four-person team and set up the SVM baseline using scikit-learn. Its best grid-search setting reached 56.5% test accuracy.",
          "Trained the final classifier using a pretrained DenseNet201 in PyTorch with frozen weights and a new four-class output layer, reaching 81% accuracy on a 200-photo test set the team collected, 24.5 percentage points above the SVM baseline.",
          "Recorded the project demo, photographing one new item per category. The model classified 3 of the 4 correctly and mistook a non-recyclable trash item for recycling."
        ]
      }
    ]
  },
  experience: {
    heading: "Experience",
    role: "Research Intern",
    org: dated("Institute of Automation, Chinese Academy of Sciences · Beijing, China · May 2023 – Aug 2023"),
    bullets: [
      "Built an anomaly dataset by labeling anomalous events in 1,000+ highway camera videos, later used to train highway cameras to detect them.",
      "Used optical flow in OpenCV and VidStab to stabilize highway footage in real time for anomaly detection."
    ]
  },
  education: {
    heading: "Education",
    items: [
      {
        school: "University of Toronto",
        degree: dated("Master of Engineering (MEng), Industrial Engineering · Sep 2025 – Feb 2027 (expected)"),
        coursework: "Coursework: Stochastic Processes, Markov Decision Processes, Stochastic Simulation, Nonlinear Optimization, Data Science & Analytics, Reinforcement Learning"
      },
      {
        school: "University of Toronto",
        degree: dated("Bachelor of Applied Science (BASc), Industrial Engineering, with Honours · Sep 2021 – May 2025"),
        coursework: "Coursework: Machine Learning, Probability, Statistics, Operational Research, Scheduling",
        honour: "Dean's Honour List (7 terms)"
      }
    ]
  },
  skills: {
    heading: "Skills",
    items: [
      skill("Software: Python, R, Java, MATLAB, Simio, MS Excel, SQL"),
      skill("Libraries: NumPy, pandas, SciPy, statsmodels, scikit-learn, PyTorch, torchvision, SimPy, OpenCV, Matplotlib")
    ]
  },
  footer: {
    contact: "Email: wenyanjie1213@gmail.com · LinkedIn · GitHub",
    copyright: "© 2026 Yanjie (Stephen) Wen"
  }
} as const;

function contactLinks({ hero, footer, contactPage, resumePage }: typeof content) {
  const resume = hero.ctas.find(link => link.id === "resume");
  const linkedin = hero.ctas.find(link => link.id === "linkedin");
  const github = hero.ctas.find(link => link.id === "github");
  const email = hero.ctas.find(link => link.id === "email");
  if (!resume || !linkedin || !github || !email) throw new Error("Missing required hero CTA");
  if (hero.ctas.map(({ id }) => id).join(",") !== "resume,linkedin,github,email" ||
      hero.ctas.some(({ label }) => !label.trim() || label !== label.trim())) {
    throw new Error("Invalid CTA order or label");
  }
  const address = contactPage.email;
  if (resume.href !== "/resume/" || email.href !== "/contact/" ||
      !/^\/[\w.-]+\.pdf$/.test(resumePage.pdf) ||
      !/^https?:\/\/linkedin\.com\/in\/[\w-]+$/.test(linkedin.href) ||
      !/^https?:\/\/github\.com\/[\w-]+$/.test(github.href) ||
      !/^[\w.+-]+@[\w-]+(?:\.[\w-]+)+$/.test(address) ||
      linkedin.href !== "https://" + contactPage.linkedin || github.href !== "https://" + contactPage.github) {
    throw new Error("Invalid CTA destination");
  }
  if (footer.contact !== `${email.label}: ${address} · ${linkedin.label} · ${github.label}`) {
    throw new Error("Footer contact line does not match CTA links");
  }
  return { email, address, linkedin, github, resume };
}

const links = contactLinks(content);
export const site = {
  ...content,
  footer: { ...content.footer, links },
  contactPage: { ...content.contactPage, links },
};
