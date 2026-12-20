import type { GradeComponentScore } from './types';

/**
 * Pure calculation utilities for KIU-UDC MVP.
 * Note per PDF Section 2 Baseline Rule: Grading scales and fee amounts are configurable policy baselines for MVP/pilot demo.
 */
export function calculateLetterGrade(totalScore: number): { letterGrade: string; gradePoints: number } {
  const rounded = Math.round(totalScore);
  if (rounded >= 85) return { letterGrade: 'A', gradePoints: 4.0 };
  if (rounded >= 80) return { letterGrade: 'A-', gradePoints: 3.7 };
  if (rounded >= 75) return { letterGrade: 'B+', gradePoints: 3.3 };
  if (rounded >= 70) return { letterGrade: 'B', gradePoints: 3.0 };
  if (rounded >= 65) return { letterGrade: 'B-', gradePoints: 2.7 };
  if (rounded >= 60) return { letterGrade: 'C+', gradePoints: 2.3 };
  if (rounded >= 55) return { letterGrade: 'C', gradePoints: 2.0 };
  if (rounded >= 50) return { letterGrade: 'D', gradePoints: 1.0 };
  return { letterGrade: 'F', gradePoints: 0.0 };
}

export function computeGradeEntry(input: {
  studentId: string;
  assignmentsScore: number;
  quizzesScore: number;
  midtermScore: number;
  finalExamScore: number;
  remarks?: string;
}): GradeComponentScore {
  const assignmentsScore = clamp(input.assignmentsScore, 0, 30);
  const quizzesScore = clamp(input.quizzesScore, 0, 10);
  const midtermScore = clamp(input.midtermScore, 0, 20);
  const finalExamScore = clamp(input.finalExamScore, 0, 40);
  const totalScore = Math.round((assignmentsScore + quizzesScore + midtermScore + finalExamScore) * 100) / 100;
  const { letterGrade, gradePoints } = calculateLetterGrade(totalScore);
  return {
    studentId: input.studentId,
    assignmentsScore,
    quizzesScore,
    midtermScore,
    finalExamScore,
    totalScore,
    letterGrade,
    gradePoints,
    remarks: input.remarks,
  };
}

export function calculateGpa(records: Array<{ gradePoints: number; creditHours: number }>): number {
  let totalPoints = 0;
  let totalCredits = 0;
  for (const r of records) {
    if (r.creditHours > 0) {
      totalPoints += r.gradePoints * r.creditHours;
      totalCredits += r.creditHours;
    }
  }
  if (totalCredits === 0) return 0;
  return Math.round((totalPoints / totalCredits) * 100) / 100;
}

export function calculateAttendancePercentage(
  records: Array<{ status: 'Present' | 'Absent' | 'Late' | 'Excused' }>
): number {
  if (records.length === 0) return 100;
  const attended = records.filter((r) => r.status === 'Present' || r.status === 'Late' || r.status === 'Excused').length;
  return Math.round((attended / records.length) * 1000) / 10;
}

/**
 * Money formatting strictly from integer minor units (paisa).
 * 1 PKR = 100 paisa. Never uses floating point arithmetic for storage/totals.
 */
export function formatPkrFromPaisa(paisa: number): string {
  const negative = paisa < 0;
  const absPaisa = Math.abs(Math.round(paisa));
  const whole = Math.floor(absPaisa / 100);
  const remainder = absPaisa % 100;
  const formattedWhole = whole.toLocaleString('en-PK');
  const suffix = remainder > 0 ? `.${String(remainder).padStart(2, '0')}` : '';
  return `${negative ? '-' : ''}PKR ${formattedWhole}${suffix}`;
}

function clamp(val: number, min: number, max: number): number {
  if (Number.isNaN(val)) return min;
  return Math.min(max, Math.max(min, val));
}
