import React, { useState, useEffect } from 'react';
import { Upload, CheckCircle, Loader2, AlertCircle, FileText, X, Video, Sparkles, Target, Search } from 'lucide-react';
import { gradeSubmission, generateWorkbook } from '../services/geminiService';
import type { FileData, GradingResult, UserProfile } from '../types';
// import { jsPDF } from "jspdf";
import { auth, db } from '../firebaseConfig';
import { doc, getDoc, updateDoc, increment, collection, query, where, getDocs, orderBy } from "firebase/firestore";

interface AiGradingProps {
    onClose: () => void;
}

export const AiGrading: React.FC<AiGradingProps> = ({ onClose }) => {
    // START: Multi-file state change
    const [files, setFiles] = useState<File[]>([]);

    // Selection State
    const [availableUniversities, setAvailableUniversities] = useState<string[]>([]);
    const [availableYears, setAvailableYears] = useState<string[]>([]);
    const [availableProblems, setAvailableProblems] = useState<any[]>([]); // {id, problemNumber, problemImageUrl, ...}

    const [selectedUniversity, setSelectedUniversity] = useState("");
    const [selectedYear, setSelectedYear] = useState("");
    const [selectedProblemId, setSelectedProblemId] = useState("");
    const [selectedModel, setSelectedModel] = useState<string>("gemini-2.0-flash-exp"); // Default Model
    const [selectedProblemData, setSelectedProblemData] = useState<any>(null);

    const [problemFile, setProblemFile] = useState<File | null>(null); // For manual upload (still supported if "Manual" mode?) -> Let's keep it as fallback or optional? 
    // Actually user wants to SELECT from DB. If they select, we use DB image.
    // If we want to allow "Manual Mode", we need a toggle. For now, let's focus on DB mode as primary.
    // Keeping problemFile state for now just in case defined elsewhere, but we might not use it for DB flow.
    const [criteriaFile, setCriteriaFile] = useState<File | null>(null);
    const [videoFile, setVideoFile] = useState<File | null>(null);
    // END: Multi-file state change
    const [isLoading, setIsLoading] = useState(false);
    const [result, setResult] = useState<GradingResult | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [isLoadingWorkbook, setIsLoadingWorkbook] = useState(false);

    // Credit System
    const [userProfile, setUserProfile] = useState<UserProfile | null>(null);

    useEffect(() => {
        const fetchProfile = async () => {
            if (auth.currentUser) {
                const docRef = doc(db, "users", auth.currentUser.uid);
                const docSnap = await getDoc(docRef);
                if (docSnap.exists()) {
                    setUserProfile(docSnap.data() as UserProfile);
                }
            }
        };
        fetchProfile();
    }, []);

    // Initialize: Fetch Universities
    useEffect(() => {
        const fetchUniversities = async () => {
            try {
                // Fetch from 'universities' collection for unique names
                const q = query(collection(db, 'universities'), orderBy('name')); // Assuming 'name' exists
                // If 'universities' collection is not reliable, we can query unique from textbook_problems but that's expensive.
                // Previous code in UniversityMaterials used 'universities' collection.
                const snap = await getDocs(q);
                const uniList = snap.docs.map(d => d.data().name).filter(Boolean);
                setAvailableUniversities(uniList);
            } catch (e) {
                console.error("Failed to fetch universities", e);
            }
        };
        fetchUniversities();
    }, []);

    // When University Changes -> Fetch Years
    useEffect(() => {
        if (!selectedUniversity) {
            setAvailableYears([]);
            return;
        }
        const fetchYears = async () => {
            // We can query textbook_problems where university == selected
            // But to get unique years efficiently, we might need a composite index or just client-side filtering if not too huge.
            // Or use the 'universities' doc which had availableYears array.
            try {
                const uniDocRef = doc(db, 'universities', selectedUniversity); // ID is name?
                const uniSnap = await getDoc(uniDocRef);
                if (uniSnap.exists()) {
                    const data = uniSnap.data();
                    if (data.availableYears) {
                        setAvailableYears(data.availableYears.sort().reverse());
                        return;
                    }
                }

                // Fallback: Query all problems for this uni and extract years (expensive-ish but safer if doc missing)
                const q = query(collection(db, "textbook_problems"), where("university", "==", selectedUniversity));
                const snap = await getDocs(q);
                const years = new Set<string>();
                snap.forEach(d => {
                    if (d.data().examYear) years.add(d.data().examYear);
                });
                setAvailableYears(Array.from(years).sort().reverse());
            } catch (e) {
                console.error("Error fetching years", e);
            }
        };

        fetchYears();
        setSelectedYear("");
        setSelectedProblemId("");
        setSelectedProblemData(null);
    }, [selectedUniversity]);

    // When Year Changes -> Fetch Problems
    useEffect(() => {
        if (!selectedUniversity || !selectedYear) {
            setAvailableProblems([]);
            return;
        }
        const fetchProblems = async () => {
            const q = query(
                collection(db, "textbook_problems"),
                where("university", "==", selectedUniversity),
                where("examYear", "==", selectedYear)
            );
            const snap = await getDocs(q);
            const probs = snap.docs.map(d => ({
                id: d.id,
                ...d.data()
            }));
            // Sort by problem number/type if possible
            probs.sort((a: any, b: any) => (a.problemNumber || "").localeCompare(b.problemNumber || ""));
            setAvailableProblems(probs);
        };
        fetchProblems();
        setSelectedProblemId("");
        setSelectedProblemData(null);
    }, [selectedUniversity, selectedYear]);

    // When Problem Selected
    useEffect(() => {
        if (!selectedProblemId) {
            setSelectedProblemData(null);
            return;
        }
        const prob = availableProblems.find(p => p.id === selectedProblemId);
        setSelectedProblemData(prob || null);
    }, [selectedProblemId, availableProblems]);

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files) {
            // Convert FileList to Array and append to existing files
            const newFiles = Array.from(e.target.files);
            setFiles(prev => [...prev, ...newFiles]);
        }
    };

    const removeFile = (indexToRemove: number) => {
        setFiles(prev => prev.filter((_, index) => index !== indexToRemove));
    };

    const convertToBase64 = (file: File): Promise<string> => {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.readAsDataURL(file);
            reader.onload = () => resolve(reader.result as string);
            reader.onerror = error => reject(error);
        });
    };



    const handleGrade = async () => {
        // Validation
        if (!selectedUniversity || !selectedYear || !selectedProblemId) {
            alert("대학교, 연도, 문항을 모두 선택해주세요.");
            return;
        }
        if (files.length === 0) {
            alert("최소 한 장 이상의 답안지 이미지를 업로드해주세요.");
            return;
        }

        // Credit Check & Deduct Logic
        const isPremiumModel = selectedModel.includes("gemini-3.0-pro") || selectedModel.includes("gemini-2.0-pro");
        const GRADING_COST = isPremiumModel ? 5 : 1;

        if (!auth.currentUser || !userProfile) {
            alert("로그인이 필요합니다.");
            return;
        }
        if ((userProfile.tokens || 0) < GRADING_COST) {
            alert(`채점 크레딧이 부족합니다. (필요: ${GRADING_COST}, 보유: ${userProfile.tokens || 0})`);
            return;
        }

        if (!confirm(`AI 채점을 시작하시겠습니까? (${GRADING_COST} 크레딧 차감)`)) return;

        setIsLoading(true);
        setError(null);

        try {
            // Deduct Credit
            const userRef = doc(db, "users", auth.currentUser.uid);
            await updateDoc(userRef, {
                tokens: increment(-GRADING_COST)
            });
            // Update local state for UI
            setUserProfile(prev => prev ? { ...prev, tokens: (prev.tokens || 0) - GRADING_COST } : null); // Simple update

            // Process answer files
            const fileDataPromises = files.map(async (file) => {
                const base64Data = await convertToBase64(file);
                return {
                    mimeType: file.type,
                    data: base64Data
                } as FileData;
            });
            const solutionFiles = await Promise.all(fileDataPromises);

            // Process optional problem file (Legacy manual) OR Download from DB
            let problemFileData: FileData | undefined;
            if (selectedProblemData?.problemImageUrl) {
                // Fetch and convert DB image
                try {
                    const resp = await fetch(selectedProblemData.problemImageUrl);
                    const blob = await resp.blob();
                    const base64 = await new Promise<string>((resolve) => {
                        const reader = new FileReader();
                        reader.onloadend = () => resolve(reader.result as string);
                        reader.readAsDataURL(blob);
                    });
                    problemFileData = { mimeType: blob.type, data: base64 };
                } catch (e) {
                    console.error("Failed to load problem image", e);
                }
            } else if (problemFile) {
                const base64 = await convertToBase64(problemFile);
                problemFileData = { mimeType: problemFile.type, data: base64 };
            }

            // Process optional criteria (Manual) OR DB Solution
            let criteriaFileData: FileData | undefined;
            if (selectedProblemData?.solutionImageUrl) {
                try {
                    const resp = await fetch(selectedProblemData.solutionImageUrl);
                    const blob = await resp.blob();
                    const base64 = await new Promise<string>((resolve) => {
                        const reader = new FileReader();
                        reader.onloadend = () => resolve(reader.result as string);
                        reader.readAsDataURL(blob);
                    });
                    criteriaFileData = { mimeType: blob.type, data: base64 };
                } catch (e) {
                    console.error("Failed to load solution image", e);
                }
            } else if (criteriaFile) {
                const base64 = await convertToBase64(criteriaFile);
                criteriaFileData = { mimeType: criteriaFile.type, data: base64 };
            }

            // Process optional video file
            let videoFileData: FileData | undefined;
            if (videoFile) {
                const base64 = await convertToBase64(videoFile);
                videoFileData = { mimeType: videoFile.type, data: base64 };
            }

            const gradingResult = await gradeSubmission(solutionFiles, {
                university: selectedUniversity,
                year: selectedYear,
                problemNumber: selectedProblemData?.problemNumber || "1",
                unit: "수리논술",
                problemFile: problemFileData,
                criteriaFile: criteriaFileData,
                videoFile: videoFileData,
            }, selectedModel);

            setResult(gradingResult);
        } catch (err: any) {
            console.error(err);
            const errorMessage = err?.message || err?.toString() || "알 수 없는 오류가 발생했습니다.";
            setError(`오류 발생: ${errorMessage}`);
        } finally {
            setIsLoading(false);
        }
    };

    const handleGenerateWorkbook = async () => {
        if (!result) return;

        // 1. Credit Check
        if (!auth.currentUser || !userProfile) {
            alert("오답노트는 로그인 후 이용할 수 있습니다.");
            return;
        }

        const WORKBOOK_COST = 3;
        const isFree = !userProfile.isFreeWorkbookUsed;
        const currentTokens = userProfile.tokens || 0;

        if (!isFree && currentTokens < WORKBOOK_COST) {
            alert(`크레딧이 부족합니다. (필요: ${WORKBOOK_COST}, 보유: ${currentTokens})\n충전 후 이용해주세요.`);
            return;
        }

        if (!confirm(isFree ? "첫 오답노트는 무료입니다! 생성하시겠습니까?" : `오답노트 생성에 ${WORKBOOK_COST} 크레딧이 차감됩니다. 진행하시겠습니까?`)) {
            return;
        }

        setIsLoadingWorkbook(true);

        try {
            // 2. Generate Content via AI
            const studentName = auth.currentUser.displayName || "학생";
            const workbookContent = await generateWorkbook(
                {
                    university: selectedUniversity,
                    year: selectedYear,
                    problemNumber: selectedProblemData?.problemNumber || "1",
                    unit: "수리논술"
                },
                result,
                studentName
            );

            // 3. Deduct Credits (Firestore)
            const userRef = doc(db, "users", auth.currentUser.uid);
            if (isFree) {
                await updateDoc(userRef, {
                    isFreeWorkbookUsed: true
                });
                // Update Local State
                setUserProfile(prev => prev ? { ...prev, isFreeWorkbookUsed: true } : null);
            } else {
                await updateDoc(userRef, {
                    tokens: increment(-WORKBOOK_COST)
                });
                // Update Local State directly for UI responsiveness
                setUserProfile(prev => prev ? { ...prev, tokens: (prev.tokens || 0) - WORKBOOK_COST } : null);
            }

            // 4. Create HTML Report
            // Pre-calculate dynamic HTML sections
            const detailedRows = result.detailedScores ? result.detailedScores.map((item: any) => `
                <tr>
                    <td>${item.category}</td>
                    <td>${item.maxScore}</td>
                    <td><strong>${item.score}</strong></td>
                    <td> - </td>
                </tr>
            `).join('') : '';

            const similarProblemsHtml = workbookContent.similarProblems ? workbookContent.similarProblems.map((prob: any, idx: number) => `
                <div class="problem-card">
                    <div class="problem-q">Q${idx + 1}. ${prob.question}</div>
                    <div class="problem-a"><strong>정답/풀이:</strong> ${prob.answer}</div>
                </div>
            `).join('') : '';

            const htmlContent = `
<!DOCTYPE html>
<html lang="ko">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>모의수리논술 평가 리포트 - ${workbookContent.studentName}</title>
    <!-- MathJax for rendering LaTeX -->
    <script>
    window.MathJax = {
      tex: { inlineMath: [['$', '$'], ['\\(', '\\)']] },
      svg: { fontCache: 'global' }
    };
    </script>
    <script id="MathJax-script" async src="https://cdn.jsdelivr.net/npm/mathjax@3/es5/tex-mml-chtml.js"></script>
    <style>
        @import url('https://cdn.jsdelivr.net/gh/orioncactus/pretendard/dist/web/static/pretendard.css');
        
        :root {
            --bg-color: #121212;
            --card-bg: #1e1e1e;
            --text-main: #e0e0e0;
            --text-sub: #a0a0a0;
            --accent-green: #22c55e;
            --accent-red: #ef4444;
            --accent-purple: #a855f7;
            --border-color: #333333;
        }

        body {
            font-family: 'Pretendard', sans-serif;
            background-color: var(--bg-color);
            color: var(--text-main);
            margin: 0;
            padding: 40px;
            line-height: 1.6;
        }

        .container {
            max-width: 900px;
            margin: 0 auto;
        }

        /* Header */
        .header {
            display: flex;
            justify-content: space-between;
            align-items: flex-end;
            margin-bottom: 20px;
            border-bottom: 1px solid var(--border-color);
            padding-bottom: 15px;
        }
        .header h1 {
            color: var(--accent-purple);
            font-size: 28px;
            font-weight: 800;
            margin: 0;
        }
        .header .meta {
            text-align: right;
            font-size: 12px;
            color: var(--text-sub);
        }
        .header .student-name {
            font-size: 18px;
            font-weight: 700;
            color: white;
            margin-bottom: 5px;
        }

        /* Intro Box */
        .intro-box {
            background-color: var(--card-bg);
            border: 1px solid var(--border-color);
            border-radius: 8px;
            padding: 20px;
            font-size: 14px;
            margin-bottom: 30px;
            color: var(--text-sub);
        }
        .intro-box strong { color: white; }

        /* Total Score */
        .score-section {
            background-color: var(--card-bg);
            border: 1px solid var(--border-color);
            border-radius: 8px;
            padding: 40px;
            text-align: center;
            margin-bottom: 30px;
        }
        .score-label {
            font-size: 14px;
            color: var(--text-sub);
            text-transform: uppercase;
            letter-spacing: 1px;
            margin-bottom: 15px;
        }
        .score-val {
            font-size: 60px;
            font-weight: 900;
            color: white;
            line-height: 1;
        }
        .score-max {
            font-size: 24px;
            color: var(--text-sub);
        }

        /* Tables */
        .section-title {
            font-size: 18px;
            font-weight: 700;
            color: #60a5fa; /* Blue title */
            margin-bottom: 15px;
            border-left: 4px solid #60a5fa;
            padding-left: 12px;
            margin-top: 40px;
        }
        
        table {
            width: 100%;
            border-collapse: collapse;
            background-color: var(--card-bg);
            border-radius: 8px;
            overflow: hidden;
            font-size: 14px;
        }
        th {
            background-color: #2d2d2d;
            color: var(--text-sub);
            padding: 12px 16px;
            text-align: left;
            font-weight: 600;
            border-bottom: 1px solid var(--border-color);
        }
        td {
            padding: 15px 16px;
            border-bottom: 1px solid var(--border-color);
            color: var(--text-main);
        }
        tr:last-child td { border-bottom: none; }
        .score-highlight { color: #60a5fa; font-weight: 700; }
        .score-total { color: #f472b6; font-weight: 700; } /* Pink for total */

        /* Analysis Boxes */
        .analysis-box {
            border: 1px solid var(--border-color);
            background-color: var(--card-bg);
            border-radius: 8px;
            padding: 20px;
            margin-bottom: 20px;
        }
        
        .box-green { border: 1px solid #14532d; background: #052e16; }
        .box-title-green { color: #4ade80; font-weight: 700; display: flex; items-center; gap: 8px; margin-bottom: 10px; font-size: 15px; }
        .box-content-green li { color: #bbf7d0; margin-bottom: 6px; font-size: 14px; }

        .box-red { border: 1px solid #7f1d1d; background: #450a0a; }
        .box-title-red { color: #f87171; font-weight: 700; margin-bottom: 10px; font-size: 15px; }
        .box-content-red li { color: #fecaca; margin-bottom: 6px; font-size: 14px; }

        .box-blue { border: 1px solid #1e3a8a; background: #172554; }
        .box-title-blue { color: #60a5fa; font-weight: 700; margin-bottom: 10px; font-size: 15px; }
        
        .model-answer {
            background-color: #000;
            border: 1px solid var(--border-color);
            padding: 20px;
            border-radius: 8px;
            font-family: monospace;
            color: #d1d5db;
            margin-top: 20px;
            white-space: pre-wrap;
        }

        /* Review Section */
        .review-section {
            display: grid;
            gap: 20px;
            background: var(--card-bg);
            padding: 30px;
            border-radius: 12px;
            border: 1px solid var(--border-color);
        }
        .review-item {
            margin-bottom: 15px;
        }
        .review-tag {
            display: inline-block;
            background: #374151;
            color: white;
            padding: 2px 8px;
            border-radius: 4px;
            font-size: 12px;
            margin-bottom: 5px;
            font-weight: 700;
        }
        
        /* Feedback Grid */
        .feedback-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 20px;
            margin-top: 20px;
        }
        .feedback-col {
            background: var(--card-bg);
            border: 1px solid var(--border-color);
            padding: 20px;
            border-radius: 8px;
        }
        .feedback-title {
            color: #fbbf24;
            font-weight: 700;
            margin-bottom: 12px;
            font-size: 15px;
            border-bottom: 1px solid #4b5563;
            padding-bottom: 8px;
        }
        .feedback-list {
            list-style: none;
            padding: 0;
            font-size: 13px;
            color: #d1d5db;
        }
        .feedback-list li { margin-bottom: 8px; position: relative; padding-left: 12px; }
        .feedback-list li::before { content: "•"; position: absolute; left: 0; color: #6b7280; }

        .footer {
            margin-top: 60px;
            text-align: center;
            font-size: 12px;
            color: #525252;
            border-top: 1px solid #262626;
            padding-top: 20px;
        }
    </style>
</head>
<body>
    <div class="container">
        <!-- Header -->
        <div class="header">
            <div>
                <h1>모의수리논술 평가 리포트</h1>
                <div style="font-size: 14px; color: #a3a3a3; margin-top: 4px;">
                    ${selectedUniversity} ${selectedYear} | ${selectedProblemData?.problemNumber || "문제"}
                </div>
            </div>
            <div class="meta">
                <div class="student-name">STUDENT: ${workbookContent.studentName}</div>
                <div>Generated: ${new Date().toLocaleDateString()}</div>
            </div>
        </div>

        <!-- Intro -->
        <div class="intro-box">
             안녕하세요. <strong>${workbookContent.studentName}</strong> 학생의 답안에 대한 AI 심층 분석 결과를 전달해 드립니다.<br>
             제출해주신 답안은 ${selectedUniversity}의 평가 기준인 <strong>문제 이해력, 논리적 전개, 계산의 정확성</strong>을 기준으로 분석되었습니다.
        </div>

        <!-- Score -->
        <div class="score-section">
            <div class="score-label">총점 (TOTAL SCORE)</div>
            <div>
                <span class="score-val">${result.score}</span>
                <span class="score-max"> / ${result.maxScore} 점</span>
            </div>
        </div>

        <!-- Detailed Scores -->
        <div class="section-title">| 채점 기준별 상세 점수</div>
        <table>
            <thead>
                <tr>
                    <th width="30%">평가 항목</th>
                    <th width="15%">배점</th>
                    <th width="15%">득점</th>
                    <th width="40%">비고</th>
                </tr>
            </thead>
            <tbody>
                ${detailedRows}
                <tr>
                    <td><strong>합계</strong></td>
                    <td><strong>${result.maxScore}점</strong></td>
                    <td class="score-total">${result.score}점</td>
                    <td> - </td>
                </tr>
            </tbody>
        </table>

        <!-- Question Analysis -->
        <div class="section-title">| 문제 평가 및 첨삭 (Detailed Analysis)</div>
        
        <!-- Strengths -->
        <div class="analysis-box box-green">
            <div class="box-title-green">✔️ 강점 (Strengths)</div>
            <ul class="box-content-green" style="list-style: none; padding: 0;">
                ${result.goodPoints && result.goodPoints.length > 0
                    ? result.goodPoints.map(p => `<li>• ${p}</li>`).join('')
                    : (result.subProblemDetails?.flatMap(d => d.strengths || []).map(s => `<li>• ${s}</li>`).join('') || '<li>특별히 강조할 강점이 감지되지 않았습니다.</li>')}
            </ul>
        </div>

        <!-- Weaknesses -->
        <div class="analysis-box box-red">
            <div class="box-title-red">⚠️ 약점 & 감점 요인 (Weaknesses)</div>
            <ul class="box-content-red" style="list-style: none; padding: 0;">
                ${result.deductions && result.deductions.length > 0
                    ? result.deductions.map(d => `<li>• ${d}</li>`).join('')
                    : '<li>특별한 감점 요인이 없습니다. 훌륭합니다.</li>'}
                
                ${result.weakTopics && result.weakTopics.length > 0
                    ? result.weakTopics.map(t => `<li style="margin-top:8px; color: #fca5a5;">[학습 필요] ${t}</li>`).join('')
                    : ''}
            </ul>
        </div>

        <!-- Model Answer -->
        <div style="margin-top: 30px;">
            <div style="font-weight: 700; color: #e5e7eb; margin-bottom: 10px;">모범 답안 (Model Solution)</div>
            <div class="model-answer">${result.corrections}</div>
            <div style="font-size: 12px; color: #6b7280; margin-top: 5px;">* LaTeX 수식은 자동으로 렌더링됩니다.</div>
        </div>

        <!-- Overall Review -->
        <div class="section-title">| 총평 (Overall Evaluation)</div>
        <div class="review-section">
            <div style="color: #d1d5db; white-space: pre-wrap;">${result.feedback}</div>
        </div>

        <!-- Feedback for Improvement -->
        <div class="section-title">| 개선을 위한 피드백 (Feedback)</div>
        <div style="font-size: 13px; color: #9ca3af; margin-bottom: 15px;">
            이미 만점에 가까운 실력이지만, 실전에서 더욱 돋보이는 답안을 작성하기 위한 시소한 팁을 드립니다.
        </div>
        
        <div class="feedback-grid">
            <!-- Layout Advice -->
            <div class="feedback-col">
                <div class="feedback-title">1. 답안의 가독성 (Layout)</div>
                <ul class="feedback-list">
                    ${result.feedbackDetailed?.layoutAdvice?.map((item: string) => `<li>${item}</li>`).join('') || '<li>제공된 조언이 없습니다.</li>'}
                </ul>
            </div>

            <!-- Definitions -->
            <div class="feedback-col">
                <div class="feedback-title">2. 용어의 명확한 정의</div>
                <ul class="feedback-list">
                    ${result.feedbackDetailed?.conceptDefinitions?.map((item: string) => `<li>${item.replace(':', ':<br><span style="color:#9ca3af">')}</span></li>`).join('') || '<li>특별히 정의가 필요한 용어가 없습니다.</li>'}
                </ul>
            </div>
        </div>

        <!-- Workbook Section (Original Content) -->
        <div class="section-title" style="margin-top: 60px; border-color: #a855f7; color: #a855f7;">| 오답노트 & 유사 문제 (Workbook)</div>
        
        <div style="margin-bottom: 30px;">
            <h3 style="color: #e5e7eb; font-size: 16px;">🧩 취약점 분석</h3>
            <div style="background: #262626; padding: 15px; border-radius: 8px; color: #d4d4d4; font-size: 14px;">
                ${workbookContent.weaknessAnalysis}
            </div>
        </div>

        <div style="margin-bottom: 30px;">
            <h3 style="color: #e5e7eb; font-size: 16px;">📚 핵심 개념 복습</h3>
            <div style="background: #1e3a8a; padding: 15px; border-radius: 8px; color: #bfdbfe; font-size: 14px; border: 1px solid #2563eb;">
                ${workbookContent.conceptReview}
            </div>
        </div>

        <div>
            <h3 style="color: #e5e7eb; font-size: 16px;">🎯 실전! 유사 변형 문제</h3>
            ${similarProblemsHtml}
        </div>

        <div class="footer">
            HaMa Essay Tutor AI Analysis Report | Generated by Gemini 2.0 Flash/Pro
            <br>
            <span style="color: #a855f7; font-weight: 700;">지금의 실력을 잘 유지한다면 실제 시험에서도 매우 좋은 결과를 얻을 수 있을 것입니다. 고생 많으셨습니다.</span>
        </div>
    </div>
</body>
</html>

            `;

            const blob = new Blob([htmlContent], { type: 'text/html' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${workbookContent.studentName}_Analysis_Report.html`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);

        } catch (error) {
            console.error(error);
            setError("오답노트 생성 중 오류가 발생했습니다.");
        } finally {
            setIsLoadingWorkbook(false);
        }
    };

    return (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4 overflow-y-auto">
            <div className="bg-white rounded-3xl w-full max-w-2xl shadow-2xl animate-fade-in-up my-8">
                {/* Header */}
                <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-slate-50 rounded-t-3xl">
                    <h2 className="text-xl font-black text-slate-900 flex items-center gap-2">
                        <FileText className="text-indigo-600" /> AI 답안 채점
                    </h2>
                    <button onClick={onClose} className="text-slate-400 hover:text-slate-600 font-bold">✕</button>
                </div>

                <div className="p-8">
                    {!result ? (
                        <>
                            {/* Input Config */}
                            {/* Select Dropdowns */}
                            <div className="grid grid-cols-3 gap-4 mb-6">
                                <div>
                                    <label className="block text-xs font-bold text-slate-500 mb-1">대학</label>
                                    <select
                                        value={selectedUniversity}
                                        onChange={(e) => setSelectedUniversity(e.target.value)}
                                        className="w-full p-2 bg-slate-50 rounded-lg border border-slate-200 text-sm font-bold outline-none focus:border-indigo-500"
                                    >
                                        <option value="">선택</option>
                                        {availableUniversities.map(u => (
                                            <option key={u} value={u}>{u}</option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-slate-500 mb-1">연도</label>
                                    <select
                                        value={selectedYear}
                                        onChange={(e) => setSelectedYear(e.target.value)}
                                        className="w-full p-2 bg-slate-50 rounded-lg border border-slate-200 text-sm font-bold outline-none focus:border-indigo-500"
                                        disabled={!selectedUniversity}
                                    >
                                        <option value="">선택</option>
                                        {availableYears.map(y => (
                                            <option key={y} value={y}>{y}</option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-slate-500 mb-1">문항</label>
                                    <select
                                        value={selectedProblemId}
                                        onChange={(e) => setSelectedProblemId(e.target.value)}
                                        className="w-full p-2 bg-slate-50 rounded-lg border border-slate-200 text-sm font-bold outline-none focus:border-indigo-500"
                                        disabled={!selectedYear}
                                    >
                                        <option value="">선택</option>
                                        {availableProblems.map(p => {
                                            const label = `${p.examType || ''} ${p.problemType || ''} ${p.problemNumber || ''}`.trim() || "문제";
                                            return <option key={p.id} value={p.id}>{label}</option>;
                                        })}
                                    </select>
                                </div>
                            </div>

                            {/* AI Model Selection */}
                            <div className="mb-6 p-4 bg-slate-50 border border-slate-200 rounded-2xl">
                                <label className="block text-xs font-bold text-slate-500 mb-2 flex items-center gap-1">
                                    <Sparkles size={12} className="text-indigo-500" /> AI 모델 선택
                                </label>
                                <select
                                    value={selectedModel}
                                    onChange={(e) => setSelectedModel(e.target.value)}
                                    className="w-full p-3 bg-white border border-slate-200 rounded-xl font-bold text-slate-700 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 transition-all appearance-none"
                                >
                                    <option value="gemini-2.0-flash-exp">⚡ Gemini 2.0 Flash (속도/영상 최적 - 추천)</option>
                                    <option value="gemini-3.0-flash">⚡⚡ Gemini 3.0 Flash (최신/초고속)</option>
                                    <option value="gemini-1.5-pro">🧠 Gemini 1.5 Pro (심층 추론/고성능)</option>
                                    <option value="gemini-3.0-pro">💎 Gemini 3.0 Pro (최고 성능/프리미엄 - 5크레딧)</option>
                                    <option value="gemini-1.5-flash">🚀 Gemini 1.5 Flash (초고속)</option>
                                </select>
                                <p className="text-[10px] text-slate-400 mt-2 ml-1">
                                    * 'Gemini 3.0 Pro'는 프리미엄 채점으로 5크레딧이 차감됩니다. (기본 모드: 1크레딧)
                                </p>
                            </div>

                            {/* Selected Problem Preview */}
                            {selectedProblemData?.problemImageUrl && (
                                <div className="mb-6 bg-slate-50 border border-slate-200 rounded-2xl p-4 text-center">
                                    <p className="text-xs font-bold text-slate-500 mb-2">선택된 문항 미리보기</p>
                                    <div className="relative inline-block group">
                                        <img
                                            src={selectedProblemData.problemImageUrl}
                                            alt="Selected Problem"
                                            className="h-48 object-contain rounded-lg shadow-sm bg-white cursor-zoom-in"
                                            onClick={() => window.open(selectedProblemData.problemImageUrl, '_blank')}
                                        />
                                        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors rounded-lg flex items-center justify-center pointer-events-none">
                                            <Search className="text-white opacity-0 group-hover:opacity-100 drop-shadow-md" />
                                        </div>
                                    </div>
                                    <p className="text-[10px] text-slate-400 mt-2">클릭하여 확대</p>
                                </div>
                            )}

                            {/* Optional Uploads: Problem, Criteria, VIDEO */}
                            {/* Optional Uploads: Problem, Criteria, VIDEO */}
                            <div className="grid grid-cols-3 gap-4 mb-6">
                                {/* Problem File */}
                                {selectedProblemData?.problemImageUrl ? (
                                    <div className="border border-indigo-200 bg-indigo-50 rounded-xl p-4 relative">
                                        <label className="block text-xs font-bold text-indigo-600 mb-1">문제 파일 (자동연동)</label>
                                        <div className="flex items-center gap-2 overflow-hidden mb-2">
                                            <div className="w-8 h-8 bg-white rounded-lg flex items-center justify-center text-indigo-600 shrink-0 border border-indigo-100">
                                                <CheckCircle size={16} />
                                            </div>
                                            <span className="text-xs text-indigo-700 truncate font-bold">
                                                DB 연동 완료
                                            </span>
                                        </div>
                                        <button
                                            onClick={() => window.open(selectedProblemData.problemImageUrl, '_blank')}
                                            className="w-full py-1.5 bg-indigo-600 text-white text-xs font-bold rounded-lg hover:bg-indigo-700 transition-colors"
                                        >
                                            문제 보기
                                        </button>
                                    </div>
                                ) : (
                                    <div className="border border-slate-200 rounded-xl p-4 hover:bg-slate-50 relative">
                                        <label className="block text-xs font-bold text-slate-500 mb-1">문제 파일 (선택)</label>
                                        <div className="flex items-center gap-2 overflow-hidden">
                                            <div className="w-8 h-8 bg-indigo-50 rounded-lg flex items-center justify-center text-indigo-500 shrink-0">
                                                <FileText size={16} />
                                            </div>
                                            <span className="text-xs text-slate-600 truncate font-medium">
                                                {problemFile ? problemFile.name : "PDF/이미지"}
                                            </span>
                                        </div>
                                        <input
                                            type="file"
                                            accept="image/*,application/pdf"
                                            onChange={(e) => e.target.files && setProblemFile(e.target.files[0])}
                                            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                                        />
                                    </div>
                                )}

                                {/* Criteria File */}
                                {selectedProblemData?.solutionImageUrl ? (
                                    <div className="border border-indigo-200 bg-indigo-50 rounded-xl p-4 relative">
                                        <label className="block text-xs font-bold text-indigo-600 mb-1">채점 기준표 (자동연동)</label>
                                        <div className="flex items-center gap-2 overflow-hidden mb-2">
                                            <div className="w-8 h-8 bg-white rounded-lg flex items-center justify-center text-indigo-600 shrink-0 border border-indigo-100">
                                                <CheckCircle size={16} />
                                            </div>
                                            <span className="text-xs text-indigo-700 truncate font-bold">
                                                해설/답안 연동됨
                                            </span>
                                        </div>
                                        <button
                                            onClick={() => window.open(selectedProblemData.solutionImageUrl, '_blank')}
                                            className="w-full py-1.5 bg-indigo-600 text-white text-xs font-bold rounded-lg hover:bg-indigo-700 transition-colors"
                                        >
                                            해설 보기
                                        </button>
                                    </div>
                                ) : (
                                    <div className="border border-slate-200 rounded-xl p-4 hover:bg-slate-50 relative">
                                        <label className="block text-xs font-bold text-slate-500 mb-1">채점 기준표 (선택)</label>
                                        <div className="flex items-center gap-2 overflow-hidden">
                                            <div className="w-8 h-8 bg-indigo-50 rounded-lg flex items-center justify-center text-indigo-500 shrink-0">
                                                <FileText size={16} />
                                            </div>
                                            <span className="text-xs text-slate-600 truncate font-medium">
                                                {criteriaFile ? criteriaFile.name : "PDF/이미지"}
                                            </span>
                                        </div>
                                        <input
                                            type="file"
                                            accept="image/*,application/pdf"
                                            onChange={(e) => e.target.files && setCriteriaFile(e.target.files[0])}
                                            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                                        />
                                    </div>
                                )}

                                {/* Video Upload */}
                                <div className="border border-indigo-100 bg-indigo-50 rounded-xl p-4 hover:bg-indigo-100 relative transition-colors">
                                    <label className="block text-xs font-bold text-indigo-600 mb-1">설명 동영상 (강추)</label>
                                    <div className="flex items-center gap-2 overflow-hidden">
                                        <div className="w-8 h-8 bg-white rounded-lg flex items-center justify-center text-indigo-600 shrink-0 shadow-sm">
                                            <Video size={16} />
                                        </div>
                                        <span className="text-xs text-indigo-700 truncate font-medium">
                                            {videoFile ? videoFile.name : "풀이 설명 영상"}
                                        </span>
                                    </div>
                                    <input
                                        type="file"
                                        accept="video/*"
                                        onChange={(e) => e.target.files && setVideoFile(e.target.files[0])}
                                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                                    />
                                </div>
                            </div>

                            {/* File Upload Area */}
                            <div className="border-2 border-dashed border-slate-200 rounded-2xl p-8 text-center hover:bg-slate-50 transition-colors cursor-pointer relative mb-6">
                                <input
                                    type="file"
                                    accept="image/*"
                                    capture="environment" // Mobile Camera Support
                                    multiple
                                    onChange={handleFileChange}
                                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                                />
                                <div className="flex flex-col items-center gap-3">
                                    <div className="w-16 h-16 bg-indigo-50 rounded-full flex items-center justify-center text-indigo-500">
                                        <Upload size={32} />
                                    </div>
                                    <div>
                                        <p className="font-bold text-slate-700 text-lg">
                                            답안지 사진 올리기
                                        </p>
                                        <p className="text-slate-400 text-sm mt-1">
                                            여러 장 선택 가능
                                        </p>
                                    </div>
                                </div>
                            </div>

                            {/* Selected Files List */}
                            {files.length > 0 && (
                                <div className="mb-8 space-y-2">
                                    <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">선택된 파일 ({files.length})</h3>
                                    {files.map((f, index) => (
                                        <div key={index} className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-100 text-sm">
                                            <div className="flex items-center gap-3 overflow-hidden">
                                                <div className="w-8 h-8 bg-white border border-slate-200 rounded-lg flex items-center justify-center text-indigo-600 font-bold shrink-0">
                                                    {index + 1}
                                                </div>
                                                <span className="truncate font-medium text-slate-700">{f.name}</span>
                                            </div>
                                            <button
                                                onClick={() => removeFile(index)}
                                                className="text-slate-400 hover:text-red-500 p-1 rounded-full hover:bg-red-50 transition-colors"
                                            >
                                                <X size={16} />
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}

                            {error && (
                                <div className="bg-red-50 text-red-600 p-4 rounded-xl mb-6 flex items-center gap-2 text-sm font-bold">
                                    <AlertCircle size={16} /> {error}
                                </div>
                            )}

                            <button
                                onClick={handleGrade}
                                disabled={isLoading || files.length === 0}
                                className={`w-full py-4 rounded-xl font-bold text-white text-lg transition-all flex items-center justify-center gap-2
                                    ${isLoading || files.length === 0
                                        ? 'bg-slate-300 cursor-not-allowed'
                                        : 'bg-indigo-600 hover:bg-indigo-700 shadow-xl shadow-indigo-200 hover:shadow-indigo-300 transform hover:-translate-y-1'
                                    }`}
                            >
                                {isLoading ? (
                                    <><Loader2 className="animate-spin" /> AI 동영상+답안 분석 중... (약 20초)</>
                                ) : (
                                    <>
                                        {files.length > 0
                                            ? `${files.length}장 채점 시작하기 (${selectedModel.includes("gemini-3.0-pro") || selectedModel.includes("gemini-2.0-pro") ? 5 : 1
                                            } Credit)`
                                            : "채점 시작하기"
                                        }
                                    </>
                                )}
                            </button>
                        </>
                    ) : (
                        <div className="space-y-6">
                            {/* Result View */}
                            <div className="bg-indigo-50 p-6 rounded-2xl border border-indigo-100 flex justify-between items-center animate-in zoom-in-50 duration-500">
                                <div>
                                    <span className="text-indigo-600 font-bold block mb-1">총점</span>
                                    <span className="text-4xl font-black text-indigo-900">{result.score}</span>
                                    <span className="text-indigo-400 text-lg ml-1">/ {result.maxScore}</span>
                                </div>
                                <div className="w-16 h-16 bg-white rounded-full flex items-center justify-center text-indigo-600 shadow-sm animate-bounce">
                                    <CheckCircle size={32} />
                                </div>
                            </div>

                            {/* Detailed Scores Table */}
                            {result.detailedScores && (
                                <div className="bg-slate-50 p-5 rounded-2xl border border-slate-100">
                                    <h3 className="font-bold text-slate-700 mb-4 text-sm flex items-center gap-2">
                                        <Target size={16} className="text-indigo-500" /> 상세 채점표
                                    </h3>
                                    <div className="space-y-3">
                                        {result.detailedScores.map((item, idx) => (
                                            <div key={idx} className="flex items-center justify-between text-sm">
                                                <span className="text-slate-500">{item.category}</span>
                                                <span className="font-bold text-slate-800">
                                                    {item.score} <span className="text-slate-400 font-normal">/ {item.maxScore}</span>
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            <div>
                                <h3 className="font-bold text-slate-900 mb-2">AI 총평</h3>
                                <div className="bg-slate-50 p-5 rounded-2xl text-slate-700 leading-relaxed text-sm border border-slate-100">
                                    {result.feedback}
                                </div>
                            </div>

                            {result.weakTopics.length > 0 && (
                                <div>
                                    <h3 className="font-bold text-slate-900 mb-2">취약점</h3>
                                    <div className="flex flex-wrap gap-2">
                                        {result.weakTopics.map((topic, i) => (
                                            <span key={i} className="px-3 py-1 bg-red-50 text-red-600 rounded-full text-xs font-bold border border-red-100">
                                                {topic}
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            )}

                            <div className="pt-4 space-y-3">
                                <button
                                    onClick={handleGenerateWorkbook}
                                    disabled={isLoadingWorkbook}
                                    className={`
                                        w-full py-4 text-white font-bold rounded-xl shadow-lg transition-all flex items-center justify-center gap-2 hover:scale-[1.02]
                                        ${isLoadingWorkbook ? 'bg-indigo-400' : 'bg-gradient-to-r from-indigo-600 to-indigo-500 hover:from-indigo-700 hover:to-indigo-600 shadow-indigo-200'}
                                    `}
                                >
                                    {isLoadingWorkbook ? (
                                        <Loader2 className="animate-spin" />
                                    ) : (
                                        <Sparkles size={18} className="text-yellow-300" />
                                    )}
                                    {isLoadingWorkbook
                                        ? "오답노트 생성 중..."
                                        : userProfile?.isFreeWorkbookUsed
                                            ? "나만의 오답노트 만들기 (3 Credit)"
                                            : "나만의 오답노트 만들기 (첫 회 무료!)"
                                    }
                                </button>

                                <button
                                    onClick={() => { setResult(null); setFiles([]); }} // Clean up files
                                    className="w-full py-4 bg-white border border-slate-200 text-slate-600 font-bold rounded-xl hover:bg-slate-50 transition-colors"
                                >
                                    다른 답안 채점하기
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            </div >
        </div >
    );
};
