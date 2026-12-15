import {
  BriefcaseBusiness,
  Compass,
  FileCheck2,
  FilePenLine,
  GitCompareArrows,
  Layers3,
  LayoutDashboard,
  Settings,
  Sparkles,
  UserRound,
} from "lucide-react";

export const NAV_GROUPS = [
  {
    id: "workspace",
    label: "WORKSPACE",
    items: [
      {
        label: "Dashboard",
        path: "/dashboard",
        icon: LayoutDashboard,
        sectionTitle: "Workspace",
        pageTitle: "Overview",
      },
      {
        label: "Applications",
        path: "/applications",
        icon: BriefcaseBusiness,
        sectionTitle: "Workspace",
        pageTitle: "Applications",
      },
    ],
  },
  {
    id: "resume-studio",
    label: "RESUME STUDIO",
    items: [
      {
        label: "Resume Builder",
        path: "/resume-builder",
        icon: FilePenLine,
        sectionTitle: "Resume Studio",
        pageTitle: "Resume Builder",
        badge: "Soon",
      },
      {
        label: "Resume Analyzer",
        path: "/resume-analyzer",
        aliases: ["/resume"],
        icon: FileCheck2,
        sectionTitle: "Resume Studio",
        pageTitle: "Resume Analyzer",
      },
      {
        label: "Job Matcher",
        path: "/job-matcher",
        icon: GitCompareArrows,
        sectionTitle: "Resume Studio",
        pageTitle: "Job Matcher",
      },
    ],
  },
  {
    id: "career-intelligence",
    label: "CAREER INTELLIGENCE",
    items: [
      {
        label: "AI Career Assistant",
        path: "/ai-career",
        icon: Sparkles,
        sectionTitle: "Career Intelligence",
        pageTitle: "AI Career Assistant",
      },
      {
        label: "Skill Gap Analysis",
        path: "/skill-gap",
        icon: Layers3,
        sectionTitle: "Career Intelligence",
        pageTitle: "Skill Gap Analysis",
        badge: "Soon",
      },
      {
        label: "Career Journey",
        path: "/career-journey",
        icon: Compass,
        sectionTitle: "Career Intelligence",
        pageTitle: "Career Journey",
        badge: "Soon",
      },
    ],
  },
  {
    id: "account",
    label: "ACCOUNT",
    items: [
      {
        label: "Profile",
        path: "/profile",
        icon: UserRound,
        sectionTitle: "Account",
        pageTitle: "Profile",
      },
      {
        label: "Settings",
        path: "/settings",
        icon: Settings,
        sectionTitle: "Account",
        pageTitle: "Settings",
      },
    ],
  },
];

export function isNavItemActive(item, pathname) {
  if (pathname === item.path) return true;
  if (item.aliases?.includes(pathname)) return true;
  return false;
}

export function getRouteMetadata(pathname) {
  for (const group of NAV_GROUPS) {
    for (const item of group.items) {
      if (isNavItemActive(item, pathname)) {
        return {
          sectionTitle: item.sectionTitle,
          pageTitle: item.pageTitle,
        };
      }
    }
  }

  return {
    sectionTitle: "CareerAI",
    pageTitle: "Workspace",
  };
}
