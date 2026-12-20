export interface PublicFacultyInfo {
  id: string;
  name: string;
  shortName: string;
  departmentCountLabel: string;
  highlightNote: string;
  description: string;
}

export interface PublicDepartmentInfo {
  id: string;
  name: string;
  facultyId: string;
  programCount: number;
}

export interface PublicCampusInfo {
  id: string;
  name: string;
  district: string;
  address: string;
  phone: string;
  email: string;
  highlights: string;
}

export interface OfficialOfficeContact {
  office: string;
  email: string;
  extension: string;
  phone: string;
}

export const KIU_KEY_FACTS = [
  { value: '28+', label: 'Academic Departments' },
  { value: '5', label: 'Faculties & Schools' },
  { value: '4', label: 'Regional Campuses' },
  { value: 'University Rd', label: 'Gilgit-Baltistan, PK' },
] as const;

export const KIU_FACULTIES: PublicFacultyInfo[] = [
  {
    id: 'life-sciences',
    name: 'Faculty of Life Sciences',
    shortName: 'Life Sciences',
    departmentCountLabel: '7 Departments · 27+ PhDs',
    highlightNote: '27+ PhD Faculty',
    description:
      'Advancing mountain agriculture, biodiversity conservation, animal sciences, food security, and allied health research across Gilgit-Baltistan.',
  },
  {
    id: 'social-sciences',
    name: 'Faculty of Social Sciences',
    shortName: 'Social Sciences',
    departmentCountLabel: '4 Departments',
    highlightNote: 'Governance & Economy',
    description:
      'Preparing leaders in sustainable enterprise, development economics, international relations, and Himalayan mountain sociology.',
  },
  {
    id: 'natural-sciences',
    name: 'Faculty of Natural Sciences and Technology',
    shortName: 'Natural Sciences & Tech',
    departmentCountLabel: '8 Departments',
    highlightNote: 'Engineering & Pure Sciences',
    description:
      'Driving applied engineering, geology, mountain hazard resilience, chemistry, physics, and mathematical modeling.',
  },
  {
    id: 'arts-humanities',
    name: 'Faculty of Arts and Humanities',
    shortName: 'Arts & Humanities',
    departmentCountLabel: '10 Departments',
    highlightNote: 'Languages, Education & Culture',
    description:
      'Strengthening educational development, linguistics, media studies, behavioral sciences, and preservation of regional languages.',
  },
  {
    id: 'computing-tech',
    name: 'School of Computing and Emerging Technologies',
    shortName: 'Computing & Emerging Tech',
    departmentCountLabel: '6 Departments',
    highlightNote: 'AI, Data Science & Software',
    description:
      'Equipping graduates in computer science, artificial intelligence, software engineering, and resilient digital infrastructure.',
  },
];

export const KIU_DEPARTMENTS: PublicDepartmentInfo[] = [
  { id: 'dept-agft', name: 'Agriculture & Food Technology', facultyId: 'life-sciences', programCount: 10 },
  { id: 'dept-chem', name: 'Chemistry', facultyId: 'natural-sciences', programCount: 8 },
  { id: 'dept-edu', name: 'Educational Development', facultyId: 'arts-humanities', programCount: 7 },
  { id: 'dept-math', name: 'Mathematics', facultyId: 'natural-sciences', programCount: 7 },
  { id: 'dept-ans', name: 'Animal Sciences', facultyId: 'life-sciences', programCount: 6 },
  { id: 'dept-mgmt', name: 'Management Sciences', facultyId: 'social-sciences', programCount: 6 },
  { id: 'dept-econ', name: 'Economics', facultyId: 'social-sciences', programCount: 6 },
  { id: 'dept-env', name: 'Environmental Sciences', facultyId: 'life-sciences', programCount: 5 },
  { id: 'dept-ling', name: 'Linguistics & Literature', facultyId: 'arts-humanities', programCount: 4 },
  { id: 'dept-pol', name: 'Politics & International Studies', facultyId: 'social-sciences', programCount: 4 },
  { id: 'dept-phys', name: 'Physics', facultyId: 'natural-sciences', programCount: 4 },
  { id: 'dept-soc', name: 'Sociology & Anthropology', facultyId: 'social-sciences', programCount: 4 },
  { id: 'dept-plant', name: 'Plant Science', facultyId: 'life-sciences', programCount: 4 },
  { id: 'dept-cs', name: 'Computer Science', facultyId: 'computing-tech', programCount: 3 },
  { id: 'dept-geo', name: 'Geology & Mountain Hazards', facultyId: 'natural-sciences', programCount: 3 },
  { id: 'dept-psych', name: 'Psychology & Human Development', facultyId: 'arts-humanities', programCount: 2 },
  { id: 'dept-media', name: 'Media & Communication', facultyId: 'arts-humanities', programCount: 2 },
  { id: 'dept-for', name: 'Forestry, Range & Wildlife Management', facultyId: 'life-sciences', programCount: 2 },
  { id: 'dept-urdu', name: 'Urdu & Regional Languages', facultyId: 'arts-humanities', programCount: 2 },
  { id: 'dept-civ', name: 'Civil Engineering & Technology', facultyId: 'natural-sciences', programCount: 2 },
  { id: 'dept-ai', name: 'Artificial Intelligence & Data Science', facultyId: 'computing-tech', programCount: 2 },
  { id: 'dept-min', name: 'Mining Engineering', facultyId: 'natural-sciences', programCount: 1 },
  { id: 'dept-ee', name: 'Electrical Engineering', facultyId: 'natural-sciences', programCount: 1 },
  { id: 'dept-sspe', name: 'Sports Sciences & Physical Education', facultyId: 'arts-humanities', programCount: 1 },
  { id: 'dept-ahs', name: 'Allied Health Sciences', facultyId: 'life-sciences', programCount: 1 },
  { id: 'dept-it', name: 'Information Technology', facultyId: 'computing-tech', programCount: 1 },
  { id: 'dept-se', name: 'Software Engineering', facultyId: 'computing-tech', programCount: 1 },
  { id: 'dept-intech', name: 'Integrated Technologies', facultyId: 'computing-tech', programCount: 1 },
];

export const KIU_CAMPUSES: PublicCampusInfo[] = [
  {
    id: 'CMP-GILGIT',
    name: 'Main Campus (Gilgit)',
    district: 'Gilgit',
    address: 'University Road, Gilgit, Gilgit-Baltistan, Pakistan',
    phone: '+92 5811 960010',
    email: 'info@kiu.edu.pk',
    highlights: 'Central Directorate, 5 Faculties & Schools, Central Library, and Research Laboratories.',
  },
  {
    id: 'CMP-HUNZA',
    name: 'KIU Hunza Campus',
    district: 'Hunza',
    address: 'Karimabad, Hunza, Gilgit-Baltistan, Pakistan',
    phone: '+92 5811 960010',
    email: 'info@kiu.edu.pk',
    highlights: 'Mountain Tourism & Hospitality, Heritage Studies, Management, and Computing Outreach.',
  },
  {
    id: 'CMP-GHIZER',
    name: 'KIU Ghizer Campus',
    district: 'Ghizer',
    address: 'Gahkuch, District Ghizer, Gilgit-Baltistan, Pakistan',
    phone: '05814-961716-19',
    email: 'info.ghizer@kiu.edu.pk',
    highlights: 'Regional Undergraduate Sciences, Teacher Education, and Valley Community Engagement.',
  },
  {
    id: 'CMP-DIAMER',
    name: 'KIU Diamer Campus',
    district: 'Diamer',
    address: 'Chilas, District Diamer, Gilgit-Baltistan, Pakistan',
    phone: '+92 5811 960010',
    email: 'info@kiu.edu.pk',
    highlights: 'Higher Education Access, Natural Sciences, and Professional Degree Programs.',
  },
];

export const KIU_OFFICIAL_DIRECTORY: OfficialOfficeContact[] = [
  {
    office: 'VC Office',
    email: 'vcoffice@kiu.edu.pk',
    extension: 'Ext. 103',
    phone: '960440',
  },
  {
    office: 'Registrar Office',
    email: 'registrar@kiu.edu.pk',
    extension: 'Ext. 104',
    phone: '960019',
  },
  {
    office: 'Finance / Treasurer',
    email: 'treasurer@kiu.edu.pk',
    extension: 'Ext. 107',
    phone: '960032',
  },
  {
    office: 'Controller of Examinations',
    email: 'controller.exams@kiu.edu.pk',
    extension: 'Ext. 132',
    phone: '960070',
  },
  {
    office: 'Director IT',
    email: 'director.it@kiu.edu.pk',
    extension: 'Ext. 105',
    phone: '960938',
  },
];

export const KIU_DEFAULT_ANNOUNCEMENTS = [
  {
    id: 'ANN-PUB-1',
    title: 'Fall 2026 Admissions & Academic Calendar — All 4 KIU Campuses',
    date: '2026-12-15',
    category: 'Admissions',
    summary:
      'Applications and merit schedules across Gilgit, Hunza, Ghizer, and Diamer campuses are managed through the Unified Digital Campus.',
  },
  {
    id: 'ANN-PUB-2',
    title: 'Low-Bandwidth Offline Assignment Draft Mode Enabled on lms.kiu.edu.pk',
    date: '2026-12-12',
    category: 'Academic Technology',
    summary:
      'Students across Gilgit-Baltistan can compose assignment drafts offline and receive server-verified receipts upon reconnection.',
  },
  {
    id: 'ANN-PUB-3',
    title: 'Official Examination Schedule & Fee Clearance Guidelines',
    date: '2026-12-08',
    category: 'Examinations',
    summary:
      'Review semester challan clearance status and download Controller-verified admit cards from your student workspace.',
  },
];

export interface PublicFaqItem {
  id: string;
  question: string;
  answer: string;
}

export const KIU_FAQS: PublicFaqItem[] = [
  {
    id: 'faq-campuses',
    question: 'Where is Karakoram International University located and what campuses does it operate?',
    answer:
      "KIU's Main Campus is located on University Road, Gilgit, Gilgit-Baltistan, Pakistan. The university operates four regional campuses: Main Campus (Gilgit), KIU Hunza Campus (Karimabad), KIU Ghizer Campus (Gahkuch), and KIU Diamer Campus (Chilas).",
  },
  {
    id: 'faq-faculties',
    question: 'How many faculties and academic departments does KIU have?',
    answer:
      'KIU is organized into 5 Faculties & Schools—Life Sciences, Social Sciences, Natural Sciences and Technology, Arts and Humanities, and Computing and Emerging Technologies—spanning 28+ academic departments.',
  },
  {
    id: 'faq-admissions',
    question: 'How do prospective students apply for admissions at KIU?',
    answer:
      'Applicants can browse BS (4-year), MS/MPhil (2-year), and PhD (3–5 year) offerings in the Departments directory, review Fall 2026 schedules under Admissions & Announcements, and contact the Admissions Office at info@kiu.edu.pk or +92 5811 960010.',
  },
  {
    id: 'faq-portals',
    question: 'How do students and staff access the KIU LMS and ERP portals?',
    answer:
      'KIU unifies public information at kiu.edu.pk, course delivery and offline-capable assignment drafts at lms.kiu.edu.pk, and governance, examinations, and finance workflows at erp.kiu.edu.pk via the Portal Sign In button.',
  },
  {
    id: 'faq-contacts',
    question: 'What are the official contact numbers and email addresses for KIU?',
    answer:
      'Reach the Main Campus exchange at +92 5811 960010 or info@kiu.edu.pk, and the KIU Ghizer Campus at 05814-961716-19 or info.ghizer@kiu.edu.pk. Direct extensions for the VC, Registrar, Treasurer, Controller of Examinations, and Director IT are listed in the footer directory.',
  },
];

