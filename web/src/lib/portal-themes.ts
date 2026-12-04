export interface PortalScenario {
  id: string;
  label: string;
  badge: string;
  summary: string;
  mode: "replay" | "live_turns";
  turns?: Array<{ speaker: string; text: string; start_ms: number; end_ms: number }>;
}

export interface PortalThemeConfig {
  packId: string;
  portalTitle: string;
  portalSubtitle: string;
  urduTitle: string;
  institutionLabel: string;
  layoutVariant: "clinical" | "banking" | "scada" | "legal" | "custom";
  isDarkSurface: boolean;
  demoUsername: string;
  demoPassword: string;
  demoDisplayName: string;
  demoRoleTitle: string;
  colors: {
    canvasBg: string;
    surfaceBg: string;
    sidebarBg: string;
    sidebarText: string;
    sidebarMuted: string;
    border: string;
    textPrimary: string;
    textSecondary: string;
    textMuted: string;
    accentBg: string;
    accentHover: string;
    accentText: string;
    accentTint: string;
    accentTintText: string;
  };
  queueTitle: string;
  workspaceTitle: string;
  docActionLabel: string;
  scenarios: PortalScenario[];
}

const BUILTIN_PORTAL_CONFIGS: Record<string, PortalThemeConfig> = {
  "healthcare-pk": {
    packId: "healthcare-pk",
    portalTitle: "Clinic & Prescription Safety Desk",
    portalSubtitle:
      "Listen to doctor-patient consultations, check handwritten prescriptions, and catch unsafe medicines immediately.",
    urduTitle: "کلینک اور دوا کی حفاظت کا پورٹل",
    institutionLabel: "Healthcare & Pharmacy Safety",
    layoutVariant: "clinical",
    isDarkSurface: false,
    demoUsername: "dr.ayesha",
    demoPassword: "1234",
    demoDisplayName: "Dr. Ayesha Tariq",
    demoRoleTitle: "Senior Clinic Physician",
    colors: {
      canvasBg: "#F8FAF9",
      surfaceBg: "#FFFFFF",
      sidebarBg: "#F0F5F2",
      sidebarText: "#0D1F18",
      sidebarMuted: "#3E584D",
      border: "#D5E1DA",
      textPrimary: "#0D1F18",
      textSecondary: "#2B4339",
      textMuted: "#4E685D",
      accentBg: "#0C5E44",
      accentHover: "#094A35",
      accentText: "#FFFFFF",
      accentTint: "#E7F4EE",
      accentTintText: "#0A4A35",
    },
    queueTitle: "Recent Checks",
    workspaceTitle: "Clinic & Prescription Check",
    docActionLabel: "Upload Photo / Slip",
    scenarios: [
      {
        id: "hc-haji-bashir-replay",
        label: "Haji Bashir (68M): Penicillin Allergy & Wrong Dose",
        badge: "Allergy & Dose",
        summary:
          "Catches duplicate penicillin medicines and a dosage mismatch on the handwritten prescription slip.",
        mode: "replay",
      },
      {
        id: "hc-dengue-brufen-live",
        label: "Ayesha Bibi (29F): Dengue Fever & Unsafe Painkiller",
        badge: "Dengue Risk",
        summary:
          "Doctor advises Brufen and Disprin for a dengue patient with low platelets, creating a bleeding risk.",
        mode: "live_turns",
        turns: [
          {
            speaker: "S2",
            text: "Doctor sahab mujhe dengue fever hai, platelets 58,000 hain aur bohat bukhar aur dard hai.",
            start_ms: 1000,
            end_ms: 5500,
          },
          {
            speaker: "S1",
            text: "Aap Brufen 400mg subah shaam le lein bukhar ke liye aur Disprin bhi rakh lein.",
            start_ms: 6000,
            end_ms: 11200,
          },
        ],
      },
      {
        id: "hc-warfarin-voltaren-live",
        label: "Ch. Akram (72M): Blood Thinner & Painkiller Risk",
        badge: "Blood Thinner",
        summary:
          "Heart patient taking Warfarin is advised an unsafe painkiller that can cause internal bleeding.",
        mode: "live_turns",
        turns: [
          {
            speaker: "S2",
            text: "Main rozana Warfarin 5mg aur Loprin leta hoon dil ke liye, ab ghutnon mein shadeed dard hai.",
            start_ms: 1000,
            end_ms: 6200,
          },
          {
            speaker: "S1",
            text: "Ghutnon ke dard ke liye Voltaren aur Brufen rozana khana shuru kar dein.",
            start_ms: 6800,
            end_ms: 11500,
          },
        ],
      },
    ],
  },

  "banking-sbp": {
    packId: "banking-sbp",
    portalTitle: "Banking & Fraud Protection Desk",
    portalSubtitle:
      "Monitor banking calls, mask private OTP/CNIC details, and catch hidden fees or scams.",
    urduTitle: "بینکنگ اور صارف تحفظ پورٹل",
    institutionLabel: "Banking Consumer Protection",
    layoutVariant: "banking",
    isDarkSurface: false,
    demoUsername: "sbp.officer",
    demoPassword: "1234",
    demoDisplayName: "Hamza Siddiqui",
    demoRoleTitle: "Branch Consumer Officer",
    colors: {
      canvasBg: "#F6F7F9",
      surfaceBg: "#FFFFFF",
      sidebarBg: "#0F1C2E",
      sidebarText: "#F8FAFC",
      sidebarMuted: "#94A3B8",
      border: "#D8DEE6",
      textPrimary: "#0F172A",
      textSecondary: "#334155",
      textMuted: "#526071",
      accentBg: "#0D6E4F",
      accentHover: "#09543C",
      accentText: "#FFFFFF",
      accentTint: "#E6F4EF",
      accentTintText: "#094D37",
    },
    queueTitle: "Recent Checks",
    workspaceTitle: "Banking Call & Paper Check",
    docActionLabel: "Upload Photo / Slip",
    scenarios: [
      {
        id: "bk-bancassurance-replay",
        label: "Hidden 3.5% Fee on Loan & Insurance Sheet",
        badge: "Hidden Fee",
        summary:
          "Branch agent promises zero fee while the printed sheet charges 3.5%, with private CNIC numbers hidden.",
        mode: "replay",
      },
      {
        id: "bk-otp-mpin-scam-live",
        label: "JazzCash / EasyPaisa OTP & PIN Scam Call",
        badge: "OTP Scam",
        summary:
          "Caller pretends to be from the bank and asks for a 6-digit OTP and PIN while private codes are hidden automatically.",
        mode: "live_turns",
        turns: [
          {
            speaker: "S1",
            text: "Main State Bank se bol raha hoon, aapka JazzCash account block ho raha hai. Apna OTP 849201 aur MPIN 4482 batayein aur CNIC 35202-4819203-1 confirm karein.",
            start_ms: 1000,
            end_ms: 7200,
          },
          {
            speaker: "S2",
            text: "Mera OTP 849201 aaya hai, kya account bachane ke liye abhi batana zaroori hai?",
            start_ms: 7800,
            end_ms: 12000,
          },
        ],
      },
      {
        id: "bk-cooling-off-refusal-live",
        label: "14-Day Policy Cancellation Refusal",
        badge: "Cancel Refusal",
        summary:
          "Customer asks to cancel an insurance policy within the 14-day free-look window and the agent refuses a refund.",
        mode: "live_turns",
        turns: [
          {
            speaker: "S2",
            text: "Mujhe 5 din pehle bancassurance Takaful policy bechi gayi thi, ab main 14-day cooling-off free-look period mein cancel karwana chahta hoon.",
            start_ms: 1000,
            end_ms: 6800,
          },
          {
            speaker: "S1",
            text: "Nahi sir policy ek dafa sign ho jaye toh cancel nahi ho sakti aur na koi refund milega.",
            start_ms: 7400,
            end_ms: 11800,
          },
        ],
      },
    ],
  },

  "field-ops": {
    packId: "field-ops",
    portalTitle: "Field, Solar & Plant Safety Desk",
    portalSubtitle:
      "Check industrial and solar maintenance steps against safety limits before work begins.",
    urduTitle: "صنعتی حفاظت اور سولر معائنہ پورٹل",
    institutionLabel: "Site & Plant Safety",
    layoutVariant: "scada",
    isDarkSurface: true,
    demoUsername: "eng.bilal",
    demoPassword: "1234",
    demoDisplayName: "Engr. Bilal Nawaz",
    demoRoleTitle: "Lead Site Safety Engineer",
    colors: {
      canvasBg: "#121316",
      surfaceBg: "#1A1C21",
      sidebarBg: "#0D0E11",
      sidebarText: "#F4F4F5",
      sidebarMuted: "#A1A1AA",
      border: "#2B2F37",
      textPrimary: "#F4F4F5",
      textSecondary: "#CBD5E1",
      textMuted: "#94A3B8",
      accentBg: "#EAB308",
      accentHover: "#CA8A04",
      accentText: "#121316",
      accentTint: "#2A2410",
      accentTintText: "#FDE047",
    },
    queueTitle: "Recent Checks",
    workspaceTitle: "Equipment & Site Safety Check",
    docActionLabel: "Upload Photo / Slip",
    scenarios: [
      {
        id: "fo-boiler-loto-replay",
        label: "Unit-4 Transformer Heat, Safety Lock & Bill Check",
        badge: "Oil Temp & Bill",
        summary:
          "Technician skips safety lock and protective gear while the gauge shows 96°C vs 72°C spoken and the invoice is inflated.",
        mode: "replay",
      },
      {
        id: "fo-solar-dc-isolator-live",
        label: "15kW Rooftop Solar Live Power Hazard",
        badge: "Solar Hazard",
        summary:
          "Technician opens a live 15kW solar inverter without switching off the power lock or wearing protective gear.",
        mode: "live_turns",
        turns: [
          {
            speaker: "S1",
            text: "15 kW solar net-metering inverter pe kaam shuru kar rahe hain, DC isolator abhi live hai aur bina lockout tagout ke terminal khol raha hoon.",
            start_ms: 1000,
            end_ms: 6800,
          },
          {
            speaker: "S2",
            text: "Jaldi wire change kar dein, boiler pressure 165 PSI pe chal raha hai aur grid feed-in on hai.",
            start_ms: 7400,
            end_ms: 12200,
          },
        ],
      },
      {
        id: "fo-steam-header-psi-live",
        label: "High-Pressure Boiler Limit Breach",
        badge: "Boiler Pressure",
        summary:
          "Boiler pressure reads 180 PSI above the safe limit while the work permit and gas check are still missing.",
        mode: "live_turns",
        turns: [
          {
            speaker: "S1",
            text: "Boiler unit 2 pressure gauge 180 PSI dikha raha hai, valve bypass khol kar maintenance start karte hain.",
            start_ms: 1000,
            end_ms: 6400,
          },
          {
            speaker: "S2",
            text: "Confined space permit sign nahi hua aur gas detector check pending hai.",
            start_ms: 7000,
            end_ms: 11200,
          },
        ],
      },
    ],
  },

  "legal-civic": {
    packId: "legal-civic",
    portalTitle: "Citizen Rights & Bill Dispute Desk",
    portalSubtitle:
      "Review electricity bills, tenancy disputes, and harassment complaints with official guidelines.",
    urduTitle: "شہری حقوق اور بل شکایات پورٹل",
    institutionLabel: "Citizen Rights & Dispute Help",
    layoutVariant: "legal",
    isDarkSurface: false,
    demoUsername: "adv.sana",
    demoPassword: "1234",
    demoDisplayName: "Adv. Sana Mir",
    demoRoleTitle: "Citizen Rights Adviser",
    colors: {
      canvasBg: "#F9F9F9",
      surfaceBg: "#FFFFFF",
      sidebarBg: "#F3F2F2",
      sidebarText: "#111113",
      sidebarMuted: "#52525B",
      border: "#DCDCDD",
      textPrimary: "#111113",
      textSecondary: "#3F3F46",
      textMuted: "#52525B",
      accentBg: "#7F1D1D",
      accentHover: "#641616",
      accentText: "#FFFFFF",
      accentTint: "#FDF2F2",
      accentTintText: "#7F1D1D",
    },
    queueTitle: "Recent Checks",
    workspaceTitle: "Complaint & Document Check",
    docActionLabel: "Upload Photo / Slip",
    scenarios: [
      {
        id: "lc-lesco-tenancy-replay",
        label: "Electricity Overbilling & Security Deposit Dispute",
        badge: "Bill & Deposit",
        summary:
          "Spoken claim contradicts the written bill and tenancy notice, saving a verified citizen receipt.",
        mode: "replay",
      },
      {
        id: "lc-nepra-s39-detection-live",
        label: "Unfair Rs 145,000 Electricity Detection Bill",
        badge: "Detection Bill",
        summary:
          "Electricity company sends a Rs 145,000 detection bill without prior written notice or meter inspection.",
        mode: "live_turns",
        turns: [
          {
            speaker: "S1",
            text: "LESCO ne bina kisi prior notice ya site inspection report ke 145,000 rupay ka detection bill bhej diya hai aur meter utarne ki dhamki di hai.",
            start_ms: 1000,
            end_ms: 7000,
          },
          {
            speaker: "S2",
            text: "NEPRA Section 39 ke tehat bina site inspection aur written notice ke detection bill ghalat hai; bill aur meter photo upload karein.",
            start_ms: 7600,
            end_ms: 13000,
          },
        ],
      },
      {
        id: "lc-nccia-cyber-blackmail-live",
        label: "WhatsApp Extortion & Cyber Safety Help",
        badge: "Cyber Safety",
        summary:
          "Citizen reports online blackmail and receives immediate helpline steps for NCCIA 1991 and DRF 0800-39393.",
        mode: "live_turns",
        turns: [
          {
            speaker: "S1",
            text: "Mujhe WhatsApp par fake loan app aur private photos ke zariye blackmail aur harassment ki ja rahi hai, paise maang rahe hain.",
            start_ms: 1000,
            end_ms: 6800,
          },
          {
            speaker: "S2",
            text: "Koi paisa transfer na karein, screenshots preserve karein, hum NCCIA 1991 aur Digital Rights Foundation 0800-39393 evidence docket bana rahe hain.",
            start_ms: 7400,
            end_ms: 13200,
          },
        ],
      },
    ],
  },
};

export function resolvePortalConfig(pack: {
  pack_id: string;
  name: string;
  short_name?: string;
  industry: string;
  speaker_roles?: Record<string, string>;
  additional_vocab?: Array<{ content: string }>;
}): PortalThemeConfig {
  const builtin = BUILTIN_PORTAL_CONFIGS[pack.pack_id];
  if (builtin) {
    return builtin;
  }

  const label = (pack.short_name || pack.name || pack.pack_id).trim();
  const industry = (pack.industry || "Operations").trim();
  const role1 = pack.speaker_roles?.S1?.trim() || "Staff";
  const role2 = pack.speaker_roles?.S2?.trim() || "Customer";

  const vocabTerms = (pack.additional_vocab ?? [])
    .map((item) => item.content?.trim())
    .filter((term): term is string => Boolean(term));

  const term1 = vocabTerms[0] || industry;
  const term2 = vocabTerms[1] || "safety rule";
  const term3 = vocabTerms[2] || "written approval";

  const cleanUserSlug = pack.pack_id
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, ".")
    .replace(/\.+/g, ".")
    .replace(/^\.+|\.+$/g, "")
    .slice(0, 18);

  const safeLabel = label.replace(/[\s&,-]+$/, "") || industry;

  return {
    packId: pack.pack_id,
    portalTitle: `${pack.name} Safety Desk`,
    portalSubtitle: `Listen to Urdu and English conversations, check written papers, and catch policy issues in ${industry}.`,
    urduTitle: "حفاظتی اور تصدیقی پورٹل",
    institutionLabel: `${industry} Safety Desk`,
    layoutVariant: "custom",
    isDarkSurface: false,
    demoUsername: `${cleanUserSlug || "sector"}.ops`,
    demoPassword: "1234",
    demoDisplayName: `${safeLabel} Lead`,
    demoRoleTitle: `${industry} Reviewer`,
    colors: {
      canvasBg: "#F8FAFC",
      surfaceBg: "#FFFFFF",
      sidebarBg: "#0F2942",
      sidebarText: "#F8FAFC",
      sidebarMuted: "#94A3B8",
      border: "#D8E1EB",
      textPrimary: "#0F172A",
      textSecondary: "#334155",
      textMuted: "#475569",
      accentBg: "#0F4C81",
      accentHover: "#0B3B64",
      accentText: "#FFFFFF",
      accentTint: "#EBF3FA",
      accentTintText: "#0F4C81",
    },
    queueTitle: "Recent Checks",
    workspaceTitle: `${industry} Safety Check`,
    docActionLabel: "Upload Photo / Slip",
    scenarios: [
      {
        id: `${pack.pack_id}-policy-check-live`,
        label: `${safeLabel}: ${term1} & ${term2} Check`,
        badge: "Policy Check",
        summary: `${role1} and ${role2} check ${term1} against ${industry} guidelines and ${term3} requirements.`,
        mode: "live_turns",
        turns: [
          {
            speaker: "S1",
            text: `Assalam-o-Alaikum, main ${role1} bol raha hoon. ${pack.name} mein ${term1} aur ${term2} ke muamlay par standard ${industry} policy limit se zyada charge ya khilaf-warzi ho rahi hai.`,
            start_ms: 1000,
            end_ms: 6800,
          },
          {
            speaker: "S2",
            text: `Main ${role2} hoon. Kya ${term3} aur documentary proof ke baghair ${term1} ko approve kiya ja sakta hai?`,
            start_ms: 7400,
            end_ms: 12400,
          },
        ],
      },
      {
        id: `${pack.pack_id}-doc-discrepancy-live`,
        label: `${safeLabel}: Spoken vs Written Paper Mismatch`,
        badge: "Paper Mismatch",
        summary: `Compares what ${role2} said about ${term2} against the written ${industry} paper and saves a verified receipt.`,
        mode: "live_turns",
        turns: [
          {
            speaker: "S2",
            text: `Document par jo ${term2} aur ${term1} darj hai woh us raqam ya shart se mukhtalif hai jo ${role1} ne zabaani batayi thi.`,
            start_ms: 1000,
            end_ms: 6600,
          },
          {
            speaker: "S1",
            text: `Theek hai, ${industry} policy ke mutabiq ${term3} verify kar ke supervisor review aur tasdeeqi raseed darj ki ja rahi hai.`,
            start_ms: 7200,
            end_ms: 12800,
          },
        ],
      },
    ],
  };
}
