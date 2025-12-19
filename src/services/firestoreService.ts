
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../firebaseConfig';

export interface ExamProblem {
    id: string;
    university: string;
    year: string;
    examName: string; // e.g., "Natural Sciences Set A"
    problemNumber: string; // e.g., "1"
    problemUrl: string; // URL to image/pdf
    solutionUrl: string; // URL to image/pdf
    criteriaUrl?: string; // Optional URL to scoring criteria
    videoUrl?: string; // Optional explanation video
}

// Collection Name
const COLLECTION_NAME = 'exam_problems';

/**
 * Fetch unique universities provided in the database
 */
export const getUniversities = async (): Promise<string[]> => {
    try {
        // Note: Firestore doesn't support "distinct" queries easily without a separate collection.
        // For now, we'll fetch all and filter client-side, OR ideally, you have a 'universities' collection.
        // Let's assume we have a separate 'metadata' document or just fetch distinctive.

        // Better Strategy for Scalability: Keep a 'metadata' doc with lists.
        // Fallback strategy: Query all docs (expensive if many) -> distinct.
        // Optimized: Let's assume the user enters university manually or we provide a static list for now
        // until the DB is populated. 
        // BUT, the prompt asks to "select university".

        // Let's try to query a specific 'universities' collection if it exists? 
        // No, let's just use a hardcoded list of popular ones for the MVP or fetch from a 'stats' collection.

        // Returning a static list for the Prototype to ensure it works immediately without DB seeding.
        return [
            "가천대", "경희대", "고려대(세종)", "광운대", "단국대", "덕성여대", "동국대",
            "부산대", "서강대", "서울과기대", "서울시립대", "서울여대", "성균관대", "성신여대",
            "숙명여대", "숭실대", "아주대", "연세대", "이화여대", "중앙대", "한국공학대",
            "한국기술교대", "한국외대", "한국항공대", "한양대(ERICA)", "홍익대"
        ];
    } catch (error) {
        console.error("Error fetching universities:", error);
        return [];
    }
};

/**
 * Fetch available years for a given university
 */
export const getYearsForUniversity = async (university: string): Promise<string[]> => {
    try {
        const q = query(
            collection(db, COLLECTION_NAME),
            where("university", "==", university)
        );

        const querySnapshot = await getDocs(q);
        const years = new Set<string>();
        querySnapshot.forEach((doc) => {
            const data = doc.data();
            if (data.year) years.add(data.year);
        });

        // Return sorted array
        return Array.from(years).sort().reverse();
    } catch (error) {
        console.error(`Error fetching years for ${university}:`, error);
        return ["2025", "2024", "2023"]; // Fallback for demo
    }
};

/**
 * Fetch problems for a specific university and year
 */
export const getProblems = async (university: string, year: string): Promise<ExamProblem[]> => {
    try {
        const q = query(
            collection(db, COLLECTION_NAME),
            where("university", "==", university),
            where("year", "==", year)
        );

        const querySnapshot = await getDocs(q);
        const problems: ExamProblem[] = [];

        querySnapshot.forEach((doc) => {
            const data = doc.data();
            problems.push({
                id: doc.id,
                university: data.university,
                year: data.year,
                examName: data.examName || "General",
                problemNumber: data.problemNumber || "1",
                problemUrl: data.problemUrl || "",
                solutionUrl: data.solutionUrl || "",
                criteriaUrl: data.criteriaUrl,
                videoUrl: data.videoUrl
            });
        });

        // Sort by exam name then problem number
        return problems.sort((a, b) => {
            if (a.examName === b.examName) {
                return a.problemNumber.localeCompare(b.problemNumber);
            }
            return a.examName.localeCompare(b.examName);
        });
    } catch (error) {
        console.error("Error fetching problems:", error);
        return [];
    }
};
