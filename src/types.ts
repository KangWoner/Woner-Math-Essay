export interface FileData {
    mimeType: string;
    data: string; // Base64 string
}

export interface ProblemMetadata {
    university: string;
    year: string;
    problemNumber: string; // e.g., "1, 2, 3"
    unit: string; // e.g., "수학 I", "수학 II"
    problemFile?: FileData; // Image or PDF of the problem
    criteriaFile?: FileData; // Image or PDF of grading criteria
    videoFile?: FileData; // Optional video explanation (mp4, webm)
}

export interface GradingResult {
    score: number;
    maxScore: number;
    feedback: string;
    detailedScores?: { category: string; score: number; maxScore: number }[]; // Detailed Rubric
    deductions: string[]; // Specific points lost
    subProblemDetails?: { // Detailed per-problem evaluation
        questionId: string;
        score: number;
        maxScore: number;
        strengths: string[];
        weaknesses: string[];
    }[];
    goodPoints?: string[]; // Deprecated but kept for compatibility
    badPoints?: string[]; // Deprecated but kept for compatibility
    weakTopics: string[]; // e.g., "미분계수 정의", "삼각함수 덧셈정리"
    corrections: string;

    // Premium Report Feature
    feedbackDetailed?: {
        layoutAdvice: string[]; // 답안 가독성/구조 조언
        conceptDefinitions: string[]; // 용어의 명확한 정의/개념 설명
    };
}

export interface Submission {
    id: string;
    studentName: string;
    timestamp: number; // Date and time
    metadata: ProblemMetadata;
    solutionFiles: FileData[]; // Image or PDF of the solution (multiple allowed)
    result: GradingResult;
}

export interface UserProfile {
    uid: string;
    email: string;
    displayName: string;
    photoURL: string;
    tokens: number; // Current currency balance
    targetUniversity: string; // Primary target
    targetMajor: string;

    // New Onboarding Fields
    grade?: string; // e.g., "고3", "N수생"
    targetUniversities?: string[]; // List of up to 5 universities

    subscriptionTier?: 'free' | 'standard' | 'pro'; // New Subscription Tier
    subscriptionExpiry?: number; // Timestamp

    // Business Logic Fields
    isFreeWorkbookUsed?: boolean; // Track if the one-time free workbook has been used
    unlockedUniversities?: string[]; // List of universities with "Free Pass" (e.g., ["Yonsei", "Hanyang"])

    createdAt: number;
}

export interface WorkbookContent {
    title: string;
    studentName: string;
    weaknessAnalysis: string; // Summary of why they got it wrong
    conceptReview: string; // Key concepts to study
    similarProblems: {
        question: string;
        solution: string;
        answer: string;
    }[];
}
