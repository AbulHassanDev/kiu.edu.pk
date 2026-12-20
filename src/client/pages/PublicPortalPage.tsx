import React, { useEffect, useId, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Globe,
  GraduationCap,
  Lock,
  Mail,
  MapPin,
  Menu,
  Phone,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { ROLE_METADATA } from '../../shared/rbac';
import type { AcademicTerm } from '../../shared/types';
import { apiRequest } from '../apiClient';
import { DEMO_USERS_LIST, useAuth } from '../AuthContext';
import { DemoBanner, EmptyState, ErrorBanner, KiuEmblem, PWAInstallButton } from '../components/UiPrimitives';
import {
  KIU_CAMPUSES,
  KIU_DEFAULT_ANNOUNCEMENTS,
  KIU_DEPARTMENTS,
  KIU_FACULTIES,
  KIU_FAQS,
  KIU_KEY_FACTS,
  KIU_OFFICIAL_DIRECTORY,
} from '../data/kiuCatalog';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { useFocusTrap } from '../hooks/useFocusTrap';

import gilgitCampusImg from '../../assets/images/campus_kiu_gilgit_1797483837611.jpg';
import hunzaCampusImg from '../../assets/images/campus_kiu_hunza_1797483838468.jpg';
import ghizerCampusImg from '../../assets/images/campus_kiu_ghizer_1797483839663.jpg';
import diamerCampusImg from '../../assets/images/campus_kiu_diamer_1797483838523.jpg';

const CAMPUS_IMAGES: Record<string, string> = {
  'CMP-GILGIT': gilgitCampusImg,
  'CMP-HUNZA': hunzaCampusImg,
  'CMP-GHIZER': ghizerCampusImg,
  'CMP-DIAMER': diamerCampusImg,
};

interface PublicOverviewResponse {
  activeTerm?: AcademicTerm;
  announcements?: Array<{ id: string; title: string; date: string; category: string; summary: string }>;
}

type EcosystemTab = 'gateway' | 'lms' | 'erp';

export const PublicPortalPage: React.FC = () => {
  const { signInDemoAccount, session, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [ssoOpen, setSsoOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState<string>(session?.user.id || 'USR-STU-001');
  const [loginError, setLoginError] = useState<string | null>(null);

  const [selectedFacultyId, setSelectedFacultyId] = useState<string>('all');
  const [deptSearch, setDeptSearch] = useState(() => searchParams.get('q') || '');
  const debouncedDeptSearch = useDebouncedValue(deptSearch, 250);
  const [ecosystemTab, setEcosystemTab] = useState<EcosystemTab>('gateway');
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [selectedDeptId, setSelectedDeptId] = useState<string | null>(null);

  const ssoTitleId = useId();
  const deptModalTitleId = useId();

  const mobileNavTrapRef = useFocusTrap<HTMLDivElement>(mobileNavOpen);
  const ssoTrapRef = useFocusTrap<HTMLDivElement>(ssoOpen);
  const deptModalTrapRef = useFocusTrap<HTMLDivElement>(Boolean(selectedDeptId));

  const { data } = useQuery({
    queryKey: ['public-overview'],
    queryFn: () => apiRequest<PublicOverviewResponse>('/public/overview'),
  });

  // Honor crawlable deep links from sitemap.xml & SearchAction (?section=...&dept=...&q=...)
  useEffect(() => {
    const q = searchParams.get('q');
    const deptParam = searchParams.get('dept');
    const section = searchParams.get('section');
    if (q !== null) {
      setDeptSearch(q);
    }
    if (deptParam && KIU_DEPARTMENTS.some((d) => d.id === deptParam)) {
      setSelectedDeptId(deptParam);
    }
    if (section) {
      const targetId = section === 'announcements' ? 'announcements' : section;
      const el = document.getElementById(targetId);
      if (el) {
        window.requestAnimationFrame(() => {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      }
    }
  }, [searchParams]);

  useEffect(() => {
    if (!ssoOpen && !mobileNavOpen && !selectedDeptId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSsoOpen(false);
        setMobileNavOpen(false);
        setSelectedDeptId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [ssoOpen, mobileNavOpen, selectedDeptId]);

  const openSsoDrawer = (presetUserId?: string) => {
    setLoginError(null);
    if (presetUserId) {
      setSelectedUserId(presetUserId);
    }
    setMobileNavOpen(false);
    setSsoOpen(true);
  };

  const handleEnterWorkspace = async (userId: string) => {
    setLoginError(null);
    try {
      const next = await signInDemoAccount(userId);
      setSsoOpen(false);
      navigate(ROLE_METADATA[next.activeAssignment.role].workspacePath);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Unable to initialize demo session.');
    }
  };

  const handleSelectFaculty = (facultyId: string) => {
    setSelectedFacultyId(facultyId);
    const el = document.getElementById('departments');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const facultyById = useMemo(() => new Map(KIU_FACULTIES.map((f) => [f.id, f])), []);

  const filteredDepartments = useMemo(() => {
    const query = debouncedDeptSearch.trim().toLowerCase();
    return KIU_DEPARTMENTS.filter((dept) => {
      if (selectedFacultyId !== 'all' && dept.facultyId !== selectedFacultyId) return false;
      if (!query) return true;
      const fac = facultyById.get(dept.facultyId);
      return (
        dept.name.toLowerCase().includes(query) ||
        (fac && fac.name.toLowerCase().includes(query))
      );
    });
  }, [selectedFacultyId, debouncedDeptSearch, facultyById]);

  const announcements = data?.announcements && data.announcements.length > 0
    ? data.announcements
    : KIU_DEFAULT_ANNOUNCEMENTS;
  const activeTermCode = data?.activeTerm?.code || 'FALL-2026';

  const navLinks = [
    { label: 'About', href: '#about' },
    { label: 'Faculties', href: '#faculties' },
    { label: 'Departments', href: '#departments' },
    { label: 'Campuses', href: '#campuses' },
    { label: 'Admissions', href: '#admissions' },
    { label: 'FAQ', href: '#faq' },
    { label: 'Contact', href: '#contact' },
  ];

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-[#172B3A] flex flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:px-4 focus:py-2.5 focus:rounded-md focus:bg-[#16324F] focus:text-white focus:text-sm focus:font-semibold focus:shadow-lg focus:outline-2 focus:outline-[#D5A441]"
      >
        Skip to main content
      </a>

      <DemoBanner contextNote="Public Portal Preview (kiu.edu.pk) · Synthetic SSO pilot roles — official institutional directory & structure." />

      {/* Sticky Top Navigation Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-[#E2E8F0]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4 lg:gap-8">
          <a
            href="#about"
            className="flex items-center gap-2.5 text-base sm:text-lg font-bold tracking-tight text-[#16324F] whitespace-nowrap shrink-0"
          >
            <KiuEmblem className="w-8 h-8 shrink-0" />
            <span className="sm:hidden">KIU Portal</span>
            <span className="hidden sm:inline">Karakoram International University</span>
          </a>

          <nav
            className="hidden lg:flex items-center gap-6 text-sm font-medium text-[#475569]"
            aria-label="Primary university navigation"
          >
            {navLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="hover:text-[#16324F] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <div className="hidden sm:block">
              <PWAInstallButton />
            </div>
            <button
              type="button"
              onClick={() => openSsoDrawer()}
              className="inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-[#16324F] bg-[#D5A441] hover:bg-[#C69532] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Portal Sign In</span>
            </button>
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open university navigation menu"
              className="lg:hidden p-2.5 text-[#16324F] hover:bg-[#F5F7FA] border border-[#CBD5E1] rounded-md shrink-0"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Navigation Drawer (< 1024px) */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex justify-end bg-black/50"
          role="dialog"
          aria-modal="true"
          aria-label="University navigation menu"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileNavOpen(false);
          }}
        >
          <div
            ref={mobileNavTrapRef}
            className="w-72 max-w-[85vw] bg-white h-full p-5 flex flex-col justify-between border-l border-[#E2E8F0]"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
                <span className="font-bold text-[#16324F]">KIU Menu</span>
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  aria-label="Close navigation menu"
                  className="p-2 text-[#475569] hover:text-[#16324F] rounded-md"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
              <nav className="flex flex-col gap-1" aria-label="Mobile navigation">
                {navLinks.map((link) => (
                  <a
                    key={link.href}
                    href={link.href}
                    onClick={() => setMobileNavOpen(false)}
                    className="px-3 py-2.5 text-sm font-medium text-[#16324F] hover:bg-[#F5F7FA] rounded-md"
                  >
                    {link.label}
                  </a>
                ))}
              </nav>
            </div>
            <div className="space-y-2.5 pt-4 border-t border-[#E2E8F0]">
              <button
                type="button"
                onClick={() => openSsoDrawer()}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#16324F] bg-[#D5A441] hover:bg-[#C69532] rounded-md"
              >
                <Lock className="w-4 h-4" aria-hidden="true" />
                <span>Portal Sign In / Demo Roles</span>
              </button>
              <PWAInstallButton />
            </div>
          </div>
        </div>
      )}

      <main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
        {/* Full-Bleed Hero Section */}
        <section id="about" aria-labelledby="hero-heading" className="scroll-mt-20 relative bg-[#16324F] text-white overflow-hidden">
          {!failedImages['hero'] ? (
            <img
              src="/og-kiu-campus.jpg"
              alt="Karakoram International University campus nestled beneath snow-capped Karakoram peaks in Gilgit"
              width={1376}
              height={768}
              loading="eager"
              decoding="sync"
              fetchPriority="high"
              referrerPolicy="no-referrer"
              onError={() => setFailedImages((p) => ({ ...p, hero: true }))}
              className="absolute inset-0 w-full h-full object-cover object-center"
            />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-[#16324F] via-[#1C4766] to-[#256D85]" />
          )}

          {/* Measured WCAG AA/AAA Multi-Stop Navy Scrim */}
          <div
            aria-hidden="true"
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(100deg, rgba(16,38,61,0.95) 0%, rgba(22,50,79,0.84) 52%, rgba(22,50,79,0.60) 100%)',
            }}
          />

          <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 sm:pt-16 lg:pt-20 pb-10 sm:pb-14">
            <div className="max-w-3xl space-y-5">
              <p className="text-xs sm:text-sm font-semibold tracking-wide text-[#F6D37A]">
                Chartered Public University · Gilgit-Baltistan, Pakistan
              </p>

              <h1
                id="hero-heading"
                className="heading-hero font-bold text-white"
              >
                Karakoram International University — Excellence in the Heart of the Karakoram
              </h1>

              <p className="text-base sm:text-lg text-slate-100 leading-[1.6] max-w-prose">
                Serving the mountain regions of Gilgit-Baltistan and beyond across four campuses with
                academic delivery, research innovation, and a unified digital campus linking{' '}
                <span className="font-mono text-[#F6D37A]">kiu.edu.pk</span>,{' '}
                <span className="font-mono text-[#F6D37A]">lms.kiu.edu.pk</span>, and{' '}
                <span className="font-mono text-[#F6D37A]">erp.kiu.edu.pk</span>.
              </p>

              <div className="pt-2 flex flex-wrap items-center gap-3">
                <a
                  href="#departments"
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-[#16324F] bg-[#D5A441] hover:bg-[#C69532] rounded-md transition-colors whitespace-nowrap"
                >
                  <span>Explore Programs</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </a>
                <a
                  href="#admissions"
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-[#16324F]/75 hover:bg-[#256D85] border border-white/40 rounded-md transition-colors whitespace-nowrap"
                >
                  <span>Apply for Admissions</span>
                </a>
                <button
                  type="button"
                  onClick={() => openSsoDrawer()}
                  className="inline-flex items-center gap-2 px-4 py-3 text-sm font-medium text-[#F6D37A] hover:text-white underline underline-offset-4 whitespace-nowrap"
                >
                  <Lock className="w-4 h-4" aria-hidden="true" />
                  <span>Quick Demo Access (11 Roles)</span>
                </button>
              </div>
            </div>

            {/* Key Facts Glassmorphic Strip */}
            <div className="mt-10 sm:mt-12 bg-[#16324F]/85 backdrop-blur-md border border-white/20 rounded-lg p-4 sm:p-5 grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
              {KIU_KEY_FACTS.map((fact) => (
                <div key={fact.label} className="space-y-0.5">
                  <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-[#F6D37A]">
                    {fact.value}
                  </p>
                  <p className="text-xs sm:text-sm text-slate-100">{fact.label}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Faculties & Schools Interactive Grid */}
        <section id="faculties" aria-labelledby="faculties-heading" className="scroll-mt-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-prose space-y-1.5">
              <p className="text-xs font-semibold text-[#1D5B70]">Academic Structure</p>
              <h2 id="faculties-heading" className="heading-section font-bold text-[#16324F]">
                Five Faculties &amp; Schools
              </h2>
              <p className="text-sm sm:text-base text-[#475569] leading-[1.6]">
                Select any faculty or school to inspect its academic departments and degree program counts.
              </p>
            </div>
            {selectedFacultyId !== 'all' && (
              <button
                type="button"
                onClick={() => setSelectedFacultyId('all')}
                className="text-sm font-medium text-[#1D5B70] hover:underline whitespace-nowrap"
              >
                Show All 28 Departments
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {KIU_FACULTIES.map((fac, idx) => {
              const isSelected = selectedFacultyId === fac.id;
              return (
                <button
                  key={fac.id}
                  type="button"
                  onClick={() => handleSelectFaculty(fac.id)}
                  aria-pressed={isSelected}
                  className={`text-left bg-white rounded-lg p-6 border transition-all duration-150 flex flex-col justify-between group hover:shadow-sm ${
                    idx === 0 ? 'lg:col-span-2' : ''
                  } ${
                    isSelected
                      ? 'border-[#16324F] ring-1 ring-[#16324F]'
                      : 'border-[#E2E8F0] hover:border-[#256D85]'
                  }`}
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#475569]">
                      <span className="font-mono font-semibold text-[#1D5B70]">{fac.departmentCountLabel}</span>
                      <span>{fac.highlightNote}</span>
                    </div>
                    <h3 className="mt-2.5 text-lg sm:text-xl font-bold text-[#16324F] group-hover:text-[#256D85] transition-colors">
                      {fac.name}
                    </h3>
                    <p className="mt-2 text-sm text-[#475569] leading-relaxed">{fac.description}</p>
                  </div>
                  <div className="mt-5 pt-3 border-t border-[#E2E8F0] flex items-center justify-between text-xs font-semibold text-[#16324F]">
                    <span>{isSelected ? 'Filtered in Departments Directory' : 'View Departments'}</span>
                    <ChevronRight className="w-4 h-4 text-[#256D85] group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* All 28 Departments Directory with Search & Faculty Filter */}
        <section id="departments" aria-labelledby="departments-heading" className="scroll-mt-20 bg-white border-y border-[#E2E8F0] py-12 sm:py-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div className="space-y-1.5 max-w-prose">
                <p className="text-xs font-semibold text-[#1D5B70]">Academic Directory</p>
                <h2 id="departments-heading" className="heading-section font-bold text-[#16324F]">
                  28 Academic Departments
                </h2>
                <p className="text-sm text-[#475569] leading-[1.6]">
                  Showing <span className="font-mono tabular-nums font-semibold text-[#16324F]">{filteredDepartments.length}</span> of <span className="tabular-nums">{KIU_DEPARTMENTS.length}</span> departments across undergraduate, graduate, and doctoral tracks.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <div className="relative min-w-[230px]">
                  <label htmlFor="dept-search-input" className="sr-only">
                    Search departments by name or faculty
                  </label>
                  <Search className="w-4 h-4 text-[#475569] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                  <input
                    id="dept-search-input"
                    type="search"
                    value={deptSearch}
                    onChange={(e) => setDeptSearch(e.target.value)}
                    placeholder="Search 28 departments..."
                    className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#CBD5E1] rounded-md text-[#172B3A]"
                  />
                </div>
                <div className="sm:hidden">
                  <label htmlFor="dept-faculty-mobile" className="sr-only">Filter by Faculty</label>
                  <select
                    id="dept-faculty-mobile"
                    value={selectedFacultyId}
                    onChange={(e) => setSelectedFacultyId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#CBD5E1] rounded-md"
                  >
                    <option value="all">All Faculties & Schools (28)</option>
                    {KIU_FACULTIES.map((f) => (
                      <option key={f.id} value={f.id}>{f.shortName}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Desktop/Tablet Faculty Filter Segmented Bar */}
            <div className="hidden sm:flex flex-wrap gap-2" role="group" aria-label="Filter departments by faculty">
              <button
                type="button"
                aria-pressed={selectedFacultyId === 'all'}
                onClick={() => setSelectedFacultyId('all')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                  selectedFacultyId === 'all'
                    ? 'bg-[#16324F] text-white border-[#16324F]'
                    : 'bg-[#F5F7FA] text-[#172B3A] border-[#CBD5E1] hover:bg-slate-200'
                }`}
              >
                All Faculties ({KIU_DEPARTMENTS.length})
              </button>
              {KIU_FACULTIES.map((f) => {
                const count = KIU_DEPARTMENTS.filter((d) => d.facultyId === f.id).length;
                const active = selectedFacultyId === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedFacultyId(f.id)}
                    className={`px-3.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#16324F] text-white border-[#16324F]'
                        : 'bg-[#F5F7FA] text-[#172B3A] border-[#CBD5E1] hover:bg-slate-200'
                    }`}
                  >
                    {f.shortName} ({count})
                  </button>
                );
              })}
            </div>

            {filteredDepartments.length === 0 ? (
              <EmptyState
                title="No departments matched your search"
                description="Clear the search input or reset the faculty filter to view all 28 KIU departments."
                actionLabel="Reset Directory Filters"
                onAction={() => {
                  setDeptSearch('');
                  setSelectedFacultyId('all');
                }}
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
                {filteredDepartments.map((dept) => {
                  const fac = facultyById.get(dept.facultyId);
                  return (
                    <button
                      key={dept.id}
                      type="button"
                      onClick={() => setSelectedDeptId(dept.id)}
                      className="text-left bg-[#F5F7FA] border border-[#E2E8F0] hover:border-[#256D85] hover:bg-white rounded-lg p-4 flex flex-col justify-between transition-colors group"
                    >
                      <div>
                        <p className="text-xs text-[#475569]">{fac?.shortName}</p>
                        <h3 className="mt-1 text-sm sm:text-base font-semibold text-[#16324F] group-hover:text-[#256D85] transition-colors">
                          {dept.name}
                        </h3>
                      </div>
                      <div className="mt-3 pt-2.5 border-t border-[#E2E8F0] flex items-center justify-between text-xs">
                        <span className="font-mono tabular-nums font-semibold text-[#1D5B70] whitespace-nowrap">
                          {dept.programCount} {dept.programCount === 1 ? 'Program' : 'Programs'}
                        </span>
                        <span className="inline-flex items-center gap-1 font-medium text-[#16324F] group-hover:underline whitespace-nowrap">
                          <span>Program Details</span>
                          <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Four Campuses Showcase */}
        <section id="campuses" aria-labelledby="campuses-heading" className="scroll-mt-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-6">
          <div className="max-w-prose space-y-1.5">
            <p className="text-xs font-semibold text-[#1D5B70]">Regional Footprint</p>
            <h2 id="campuses-heading" className="heading-section font-bold text-[#16324F]">
              Four Campuses Across Gilgit-Baltistan
            </h2>
            <p className="text-sm sm:text-base text-[#475569] leading-[1.6]">
              Expanding accessible higher education from University Road Gilgit to Hunza, Ghizer, and Diamer.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {KIU_CAMPUSES.map((campus) => {
              const imgSrc = CAMPUS_IMAGES[campus.id];
              const failed = failedImages[campus.id];
              return (
                <article
                  key={campus.id}
                  className="bg-white border border-[#E2E8F0] hover:border-[#256D85] hover:shadow-sm transition-all duration-150 rounded-lg overflow-hidden flex flex-col justify-between"
                >
                  <div>
                    <div className="aspect-[4/3] w-full bg-[#16324F] overflow-hidden">
                      {imgSrc && !failed ? (
                        <img
                          src={imgSrc}
                          alt={`${campus.name} in ${campus.district}, Gilgit-Baltistan`}
                          width={1200}
                          height={896}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          onError={() => setFailedImages((p) => ({ ...p, [campus.id]: true }))}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full bg-gradient-to-br from-[#16324F] to-[#256D85] flex items-center justify-center p-4 text-white text-center">
                          <Building2 className="w-8 h-8 opacity-80" aria-hidden="true" />
                        </div>
                      )}
                    </div>
                    <div className="p-5 space-y-2">
                      <p className="text-xs font-medium text-[#1D5B70]">District {campus.district}</p>
                      <h3 className="text-lg font-bold text-[#16324F]">{campus.name}</h3>
                      <p className="text-xs text-[#475569] leading-relaxed">{campus.highlights}</p>
                    </div>
                  </div>

                  <div className="px-5 pb-5 pt-3 border-t border-[#E2E8F0] space-y-1.5 text-xs text-[#172B3A]">
                    <p className="flex items-start gap-2">
                      <MapPin className="w-3.5 h-3.5 text-[#475569] shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{campus.address}</span>
                    </p>
                    <p className="flex items-center gap-2 font-mono tabular-nums">
                      <Phone className="w-3.5 h-3.5 text-[#475569] shrink-0" aria-hidden="true" />
                      <span>{campus.phone}</span>
                    </p>
                    <p className="flex items-center gap-2 font-mono">
                      <Mail className="w-3.5 h-3.5 text-[#475569] shrink-0" aria-hidden="true" />
                      <a href={`mailto:${campus.email}`} className="text-[#1D5B70] hover:underline break-all">
                        {campus.email}
                      </a>
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* Admissions, Announcements & Digital Ecosystem Hub */}
        <section id="admissions" aria-labelledby="admissions-heading" className="scroll-mt-20 bg-white border-t border-[#E2E8F0] py-12 sm:py-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Digital Ecosystem & Admissions Hub */}
            <div className="lg:col-span-7 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg p-5 sm:p-7 space-y-5">
              <div className="space-y-1 max-w-prose">
                <p className="text-xs font-semibold text-[#1D5B70]">
                  Active Term · <span className="font-mono">{activeTermCode}</span>
                </p>
                <h2 id="admissions-heading" className="heading-section font-bold text-[#16324F]">
                  Admissions &amp; Digital Ecosystem Hub
                </h2>
                <p className="text-sm text-[#475569] leading-[1.6]">
                  One connected institutional operating environment spanning public admissions, student learning, and university administration.
                </p>
              </div>

              <div className="flex flex-wrap gap-1.5 p-1 bg-white border border-[#CBD5E1] rounded-lg" role="tablist" aria-label="Digital ecosystem portals">
                {[
                  { id: 'gateway' as const, label: 'Public Gateway (kiu.edu.pk)' },
                  { id: 'lms' as const, label: 'Student LMS (lms.kiu.edu.pk)' },
                  { id: 'erp' as const, label: 'Institutional ERP (erp.kiu.edu.pk)' },
                ].map((tab) => {
                  const selected = ecosystemTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => setEcosystemTab(tab.id)}
                      className={`flex-1 px-3 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                        selected
                          ? 'bg-[#16324F] text-white'
                          : 'text-[#475569] hover:text-[#16324F] hover:bg-[#F5F7FA]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {ecosystemTab === 'gateway' && (
                <div className="bg-white border border-[#E2E8F0] rounded-lg p-5 space-y-4">
                  <div className="flex items-start gap-3">
                    <Globe className="w-5 h-5 text-[#256D85] shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="space-y-1.5">
                      <h3 className="text-base font-bold text-[#16324F]">
                        Undergraduate, Graduate & PhD Admissions
                      </h3>
                      <p className="text-sm text-[#475569] leading-relaxed">
                        Explore degree programs across 28 departments and 4 campuses. Prospective applicants can verify departmental offerings and connect with KIU Admissions or open a Student Demo workspace.
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[#E2E8F0] text-xs">
                    <div>
                      <p className="font-semibold text-[#16324F]">BS / Undergraduate</p>
                      <p className="text-[#475569] mt-0.5">4-Year HEC-aligned degrees across all campuses</p>
                    </div>
                    <div>
                      <p className="font-semibold text-[#16324F]">MS / MPhil & PhD</p>
                      <p className="text-[#475569] mt-0.5">Research-intensive graduate tracks led by PhD faculty</p>
                    </div>
                    <div>
                      <p className="font-semibold text-[#16324F]">Scholarships & Aid</p>
                      <p className="text-[#475569] mt-0.5">Merit & need-based concessions tracked via Finance</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 pt-2">
                    <a
                      href="#departments"
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#16324F] hover:bg-[#256D85] rounded-md"
                    >
                      <BookOpen className="w-4 h-4" aria-hidden="true" />
                      <span>Browse All 28 Departments</span>
                    </a>
                    <a
                      href="mailto:info@kiu.edu.pk?subject=KIU%20Admissions%20Inquiry"
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium text-[#16324F] bg-[#F5F7FA] border border-[#CBD5E1] rounded-md hover:bg-slate-200"
                    >
                      <Mail className="w-4 h-4" aria-hidden="true" />
                      <span>Contact Admissions (info@kiu.edu.pk)</span>
                    </a>
                  </div>
                </div>
              )}

              {ecosystemTab === 'lms' && (
                <div className="bg-white border border-[#E2E8F0] rounded-lg p-5 space-y-4">
                  <div className="flex items-start gap-3">
                    <GraduationCap className="w-5 h-5 text-[#256D85] shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="space-y-1.5">
                      <h3 className="text-base font-bold text-[#16324F]">
                        Student & Faculty Learning Workspace (lms.kiu.edu.pk)
                      </h3>
                      <p className="text-sm text-[#475569] leading-relaxed">
                        Built for Gilgit-Baltistan connectivity with offline-capable assignment drafts, queued retry sync, server-confirmed submission receipts, attendance logs, and Controller-published grades.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[#E2E8F0]">
                    <button
                      type="button"
                      onClick={() => openSsoDrawer('USR-STU-001')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#16324F] hover:bg-[#256D85] rounded-md"
                    >
                      <span>Open Student Portal Demo</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openSsoDrawer('USR-FAC-001')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium text-[#16324F] bg-[#F5F7FA] border border-[#CBD5E1] rounded-md hover:bg-slate-200"
                    >
                      <span>Open Faculty Workspace Demo</span>
                    </button>
                  </div>
                </div>
              )}

              {ecosystemTab === 'erp' && (
                <div className="bg-white border border-[#E2E8F0] rounded-lg p-5 space-y-4">
                  <div className="flex items-start gap-3">
                    <ShieldCheck className="w-5 h-5 text-[#14724E] shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="space-y-1.5">
                      <h3 className="text-base font-bold text-[#16324F]">
                        University Governance, Examinations & Finance ERP (erp.kiu.edu.pk)
                      </h3>
                      <p className="text-sm text-[#475569] leading-relaxed">
                        Server-enforced RBAC + ABAC across HOD/Dean approvals, Controller examination governance, Finance integer-paisa challan reconciliation, QEC outcomes, IT Service Desk, and VC read-only analytics.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E2E8F0]">
                    {[
                      { id: 'USR-HOD-001', label: 'HOD / Dean' },
                      { id: 'USR-CTRL-001', label: 'Controller' },
                      { id: 'USR-FIN-001', label: 'Finance' },
                      { id: 'USR-QEC-001', label: 'QEC' },
                      { id: 'USR-IT-001', label: 'IT Desk' },
                      { id: 'USR-VC-001', label: 'VC Executive' },
                    ].map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => openSsoDrawer(r.id)}
                        className="px-3 py-1.5 text-xs font-medium text-[#16324F] bg-[#F5F7FA] hover:bg-slate-200 border border-[#CBD5E1] rounded-md"
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Official Notices Feed */}
            <div id="announcements" className="scroll-mt-20 lg:col-span-5 bg-white border border-[#E2E8F0] rounded-lg p-5 sm:p-7 space-y-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
                <h2 className="text-lg sm:text-xl font-bold text-[#16324F]">
                  Announcements &amp; Notices
                </h2>
                <Calendar className="w-4 h-4 text-[#256D85]" aria-hidden="true" />
              </div>
              <div className="divide-y divide-[#E2E8F0]">
                {announcements.map((ann) => (
                  <article key={ann.id} className="py-4 first:pt-1 last:pb-1 space-y-1">
                    <div className="flex items-center gap-2 text-xs text-[#475569]">
                      <span className="font-semibold text-[#1D5B70]">{ann.category}</span>
                      <span aria-hidden="true">·</span>
                      <time dateTime={ann.date} className="font-mono tabular-nums">{ann.date}</time>
                    </div>
                    <h3 className="text-sm sm:text-base font-semibold text-[#16324F]">{ann.title}</h3>
                    <p className="text-xs sm:text-sm text-[#475569] leading-[1.6]">{ann.summary}</p>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Quick Answers / FAQ Section (AEO & GEO Optimized) */}
        <section id="faq" aria-labelledby="faq-heading" className="scroll-mt-20 bg-[#F5F7FA] border-t border-[#E2E8F0] py-12 sm:py-16">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
            <div className="space-y-1.5 max-w-prose">
              <p className="text-xs font-semibold text-[#1D5B70]">Quick Answers</p>
              <h2 id="faq-heading" className="heading-section font-bold text-[#16324F]">
                Frequently Asked Questions
              </h2>
              <p className="text-sm sm:text-base text-[#475569] leading-[1.6]">
                Concise, verified answers about KIU campuses, faculties, admissions, digital portals, and official contacts.
              </p>
            </div>

            <div className="bg-white border border-[#E2E8F0] rounded-lg divide-y divide-[#E2E8F0]">
              {KIU_FAQS.map((item, idx) => (
                <details
                  key={item.id}
                  open={idx === 0}
                  className="kiu-faq-item group p-5 sm:p-6"
                >
                  <summary className="flex items-start justify-between gap-4 cursor-pointer list-none text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#256D85] rounded">
                    <h3 className="text-sm sm:text-base font-semibold text-[#16324F] leading-snug">
                      {item.question}
                    </h3>
                    <ChevronDown
                      className="kiu-faq-chevron w-5 h-5 text-[#256D85] shrink-0 mt-0.5 transition-transform duration-150"
                      aria-hidden="true"
                    />
                  </summary>
                  <p className="mt-3 text-sm text-[#475569] leading-[1.6] max-w-prose">
                    {item.answer}
                  </p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* Comprehensive Institutional Footer */}
      <footer id="contact" className="scroll-mt-20 bg-[#16324F] text-white border-t border-[#D5A441]/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-8">
          {/* University Identity & Main Contact */}
          <div className="lg:col-span-4 space-y-3">
            <div className="flex items-center gap-3">
              <KiuEmblem className="w-9 h-9 shrink-0" />
              <div>
                <p className="font-bold text-base text-white">Karakoram International University</p>
                <p className="text-xs text-[#F6D37A]">Unified Digital Campus · kiu.edu.pk</p>
              </div>
            </div>
            <p className="text-sm text-slate-200 leading-relaxed">
              University Road, Gilgit, Gilgit-Baltistan, Pakistan
            </p>
            <div className="space-y-1 text-xs sm:text-sm text-slate-200 font-mono tabular-nums">
              <p>Main Exchange: +92 5811 960010</p>
              <p>
                General Email:{' '}
                <a href="mailto:info@kiu.edu.pk" className="text-[#F6D37A] hover:underline">
                  info@kiu.edu.pk
                </a>
              </p>
              <p>
                Ghizer Campus: 05814-961716-19 ·{' '}
                <a href="mailto:info.ghizer@kiu.edu.pk" className="text-[#F6D37A] hover:underline">
                  info.ghizer@kiu.edu.pk
                </a>
              </p>
            </div>
          </div>

          {/* Official Key Offices Directory */}
          <div className="lg:col-span-5 space-y-3">
            <h2 className="text-sm font-bold text-[#F6D37A] tracking-wide">
              Official Key Offices Directory
            </h2>
            <div className="divide-y divide-white/15 text-xs sm:text-sm">
              {KIU_OFFICIAL_DIRECTORY.map((entry) => (
                <div key={entry.office} className="py-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-white">{entry.office}</span>
                  <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums text-slate-200 text-xs">
                    <a href={`mailto:${entry.email}`} className="text-[#F6D37A] hover:underline">
                      {entry.email}
                    </a>
                    <span aria-hidden="true">·</span>
                    <span>{entry.extension}</span>
                    <span aria-hidden="true">·</span>
                    <span>Ph: {entry.phone}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Campuses & Unified Portal Links */}
          <div className="lg:col-span-3 space-y-3">
            <h2 className="text-sm font-bold text-[#F6D37A] tracking-wide">
              Campuses & Portals
            </h2>
            <ul className="space-y-2 text-xs sm:text-sm text-slate-200">
              {KIU_CAMPUSES.map((c) => (
                <li key={c.id}>
                  <a href="#campuses" className="hover:text-white hover:underline">
                    {c.name}
                  </a>
                </li>
              ))}
            </ul>
            <div className="pt-2 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => openSsoDrawer()}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-[#16324F] bg-[#D5A441] hover:bg-[#C69532] rounded-md transition-colors w-fit"
              >
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Unified SSO &amp; Demo Portal</span>
              </button>
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300 font-mono">
                <a href="/llms.txt" className="hover:text-[#F6D37A] hover:underline">llms.txt</a>
                <span aria-hidden="true">·</span>
                <a href="/sitemap.xml" className="hover:text-[#F6D37A] hover:underline">sitemap.xml</a>
                <span aria-hidden="true">·</span>
                <a href="/robots.txt" className="hover:text-[#F6D37A] hover:underline">robots.txt</a>
              </div>
            </div>
          </div>
        </div>

        <div className="border-t border-white/15 bg-[#10263D]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-300">
            <p>
              KIU Unified Digital Campus · MVP Pilot Build (Synthetic Demo Workspaces, Real KIU Institutional Directory)
            </p>
            <p>Target Standards: WCAG 2.2 AA · OWASP ASVS 5.0 · NIST CSF 2.0</p>
          </div>
        </div>
      </footer>

      {/* Unified SSO & Role Switcher Slide-Over Drawer */}
      {ssoOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/55"
          role="dialog"
          aria-modal="true"
          aria-labelledby={ssoTitleId}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSsoOpen(false);
          }}
        >
          <div
            ref={ssoTrapRef}
            className="w-full max-w-md bg-white h-full overflow-y-auto border-l border-[#E2E8F0] p-6 flex flex-col justify-between space-y-6"
          >
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#E2E8F0]">
                <div className="flex items-center gap-2.5 text-[#16324F]">
                  <Lock className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <div>
                    <h2 id={ssoTitleId} className="text-lg font-bold">
                      Unified SSO & Pilot Sign In
                    </h2>
                    <p className="text-xs text-[#475569]">
                      Synthetic role switcher · Production uses KIU OIDC/SAML SSO
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSsoOpen(false)}
                  aria-label="Close Portal Sign In drawer"
                  className="p-2 text-[#475569] hover:text-[#16324F] hover:bg-[#F5F7FA] rounded-md shrink-0"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>

              {loginError && <ErrorBanner message={loginError} />}

              <div className="space-y-4">
                <div>
                  <label htmlFor="portal-role-select" className="block text-sm font-medium text-[#172B3A] mb-1.5">
                    Select Institutional Role Account (Synthetic Demo)
                  </label>
                  <select
                    id="portal-role-select"
                    value={selectedUserId}
                    onChange={(e) => setSelectedUserId(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm bg-white border border-[#CBD5E1] rounded-md text-[#172B3A]"
                  >
                    {DEMO_USERS_LIST.map((u) => (
                      <option key={u.userId} value={u.userId}>
                        {u.label} — {u.person}
                      </option>
                    ))}
                  </select>
                </div>

                {(() => {
                  const chosen = DEMO_USERS_LIST.find((u) => u.userId === selectedUserId);
                  if (!chosen) return null;
                  return (
                    <div className="bg-[#F5F7FA] border border-[#E2E8F0] rounded-md p-3.5 text-sm space-y-1">
                      <p className="font-semibold text-[#16324F]">{chosen.person}</p>
                      <p className="text-xs text-[#475569]">Scope: {chosen.scope}</p>
                      <p className="text-xs text-[#172B3A] leading-relaxed">
                        {ROLE_METADATA[chosen.role].scopeDescription}
                      </p>
                    </div>
                  );
                })()}

                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => handleEnterWorkspace(selectedUserId)}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#16324F] hover:bg-[#256D85] rounded-md transition-colors disabled:opacity-60"
                >
                  <span>{authLoading ? 'Signing In...' : 'Enter Authorized Workspace'}</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <div className="pt-4 border-t border-[#E2E8F0] space-y-2.5">
                <p className="text-xs font-medium text-[#475569]">
                  Quick Launch by Workspace (Synthetic Pilot Accounts):
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'USR-STU-001', label: 'Student Portal' },
                    { id: 'USR-FAC-001', label: 'Faculty LMS' },
                    { id: 'USR-HOD-001', label: 'HOD Oversight' },
                    { id: 'USR-DEAN-001', label: 'Dean Overview' },
                    { id: 'USR-CTRL-001', label: 'Controller Exams' },
                    { id: 'USR-QEC-001', label: 'QEC Assurance' },
                    { id: 'USR-FIN-001', label: 'Finance Ledger' },
                    { id: 'USR-REG-001', label: 'Registrar Lifecycle' },
                    { id: 'USR-IT-001', label: 'IT Service Desk' },
                    { id: 'USR-VC-001', label: 'VC Executive' },
                  ].map((quick) => (
                    <button
                      key={quick.id}
                      type="button"
                      disabled={authLoading}
                      onClick={() => handleEnterWorkspace(quick.id)}
                      className="px-3 py-2 text-xs font-medium text-left text-[#16324F] bg-[#F5F7FA] hover:bg-slate-200 border border-[#CBD5E1] rounded-md transition-colors"
                    >
                      {quick.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-[#E2E8F0] space-y-2 text-xs text-[#475569]">
              <p className="flex items-center gap-2 text-[#14724E] font-medium">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Server-enforced RBAC + ABAC & append-only audit log</span>
              </p>
              <p>
                Session tokens are held strictly in browser memory. Never enter production university credentials into this pilot preview.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Department & Programs Detail Modal */}
      {selectedDeptId && (() => {
        const dept = KIU_DEPARTMENTS.find((d) => d.id === selectedDeptId);
        if (!dept) return null;
        const fac = facultyById.get(dept.facultyId);
        const tracks = [
          {
            level: 'BS / Undergraduate (4-Year)',
            detail: '8 Semesters · Min 130–136 Credit Hours · F.Sc / FA / A-Level or equivalent per HEC criteria',
          },
          ...(dept.programCount >= 2
            ? [
                {
                  level: 'MS / MPhil Graduate Track',
                  detail: '2 Years · Coursework + Thesis · 16-Year Education + Departmental Admission Test / GAT',
                },
              ]
            : []),
          ...(dept.programCount >= 4
            ? [
                {
                  level: 'PhD / Doctoral Research Track',
                  detail: '3–5 Years · Comprehensive Exam + Dissertation supervised by HEC-approved PhD Faculty',
                },
              ]
            : []),
        ];
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 overflow-y-auto"
            role="dialog"
            aria-modal="true"
            aria-labelledby={deptModalTitleId}
            onClick={(e) => {
              if (e.target === e.currentTarget) setSelectedDeptId(null);
            }}
          >
            <div
              ref={deptModalTrapRef}
              className="w-full max-w-lg bg-white border border-[#E2E8F0] rounded-lg p-6 space-y-4"
            >
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#E2E8F0]">
                <div>
                  <p className="text-xs font-semibold text-[#1D5B70]">{fac?.name || 'KIU Faculty'}</p>
                  <h2 id={deptModalTitleId} className="text-xl font-bold text-[#16324F] mt-0.5">
                    Department of {dept.name}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedDeptId(null)}
                  aria-label="Close department details"
                  className="p-1.5 text-[#475569] hover:text-[#16324F] hover:bg-[#F5F7FA] rounded-md shrink-0"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>

              <div className="bg-[#F5F7FA] border border-[#E2E8F0] rounded-md p-3.5 grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-[#475569] block">Approved Programs</span>
                  <span className="font-mono font-bold text-[#16324F] tabular-nums">
                    {dept.programCount} Active {dept.programCount === 1 ? 'Program' : 'Programs'}
                  </span>
                </div>
                <div>
                  <span className="text-[#475569] block">Active Intake Term</span>
                  <span className="font-mono font-bold text-[#16324F]">{activeTermCode}</span>
                </div>
              </div>

              <div className="space-y-2.5">
                <h3 className="text-xs font-bold text-[#475569] tracking-wide">Degree Tracks & Eligibility Overview</h3>
                {tracks.map((tr) => (
                  <div key={tr.level} className="border border-[#E2E8F0] rounded-md p-3 text-xs space-y-0.5">
                    <p className="font-semibold text-[#16324F]">{tr.level}</p>
                    <p className="text-[#475569] leading-relaxed">{tr.detail}</p>
                  </div>
                ))}
              </div>

              <p className="text-xs text-[#475569]">
                Final merit schedules, fee structures, and seat allocations for{' '}
                <strong className="text-[#16324F]">{dept.name}</strong> are verified through the KIU Admissions Office (
                <a href="mailto:info@kiu.edu.pk" className="text-[#1D5B70] hover:underline font-mono">
                  info@kiu.edu.pk
                </a>
                ).
              </p>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDeptId(null);
                    setEcosystemTab('gateway');
                    document.getElementById('admissions')?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className="px-3.5 py-2 text-xs font-medium text-[#16324F] bg-[#F5F7FA] border border-[#CBD5E1] rounded-md hover:bg-slate-200 whitespace-nowrap"
                >
                  Open Admissions Hub
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDeptId(null);
                    openSsoDrawer('USR-STU-001');
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#16324F] hover:bg-[#256D85] rounded-md whitespace-nowrap"
                >
                  <span>Preview Student LMS Demo</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
