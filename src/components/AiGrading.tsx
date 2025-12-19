import React, { useState, useEffect } from 'react';
import { Upload, CheckCircle, Loader2, AlertCircle, FileText, X, Video, Sparkles, Target, Search } from 'lucide-react';
import { gradeSubmission, generateWorkbook } from '../services/geminiService';
import type { FileData, GradingResult, UserProfile } from '../types';
import { jsPDF } from "jspdf";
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
            // Pre-calculate dynamic HTML sections to avoid nested template literal issues
            const detailedRows = result.detailedScores ? result.detailedScores.map((item: any) => `
                <tr>
                    <td>${item.category}</td>
                    <td>${item.maxScore}</td>
                    <td><strong>${item.score}</strong></td>
                </tr>
            `).join('') : '';

            const deductionsHtml = (result.deductions && result.deductions.length > 0) ? `
                <div style="margin-top: 20px;">
                    <p style="font-weight: 700; color: #dc2626; margin-bottom: 10px; font-size: 14px;">⚠️ 감점 사유</p>
                    <ul style="list-style: none; padding: 0;">
                        ${result.deductions.map((d: string) => `<li style="margin-bottom: 5px; color: #ef4444; font-size: 14px;">• ${d}</li>`).join('')}
                    </ul>
                </div>
            ` : '';

            const weakTopicsHtml = result.weakTopics ? result.weakTopics.map((topic: string) => `<span class="tag tag-red">#${topic}</span>`).join('') : '';

            const goodPointsHtml = (result.goodPoints && result.goodPoints.length > 0) ? `
                <div style="background: #f0fdf4; border: 1px solid #bbf7d0; padding: 20px; border-radius: 12px; margin-bottom: 20px;">
                    <p style="font-weight: 700; color: #166534; margin-bottom: 10px; font-size: 16px;">👍 잘한 점 (Good Points)</p>
                    <ul style="list-style: none; padding: 0;">
                        ${result.goodPoints.map((p: string) => `<li style="margin-bottom: 5px; color: #15803d; font-size: 14px;">• ${p}</li>`).join('')}
                    </ul>
                </div>
            ` : '';

            const badPointsHtml = (result.badPoints && result.badPoints.length > 0) ? `
                <div style="background: #fef2f2; border: 1px solid #fecaca; padding: 20px; border-radius: 12px; margin-bottom: 20px;">
                    <p style="font-weight: 700; color: #b91c1c; margin-bottom: 10px; font-size: 16px;">👎 보완할 점 (Mistakes & Improvements)</p>
                    <ul style="list-style: none; padding: 0;">
                        ${result.badPoints.map((p: string) => `<li style="margin-bottom: 5px; color: #dc2626; font-size: 14px;">• ${p}</li>`).join('')}
                    </ul>
                </div>
            ` : '';

            const correctionsHtml = result.corrections ? `
                <div style="margin-top: 30px; margin-bottom: 30px;">
                     <h2 style="color: #1e293b; font-size: 18px; font-weight: 700; border-left: 5px solid #22c55e; padding-left: 12px; margin-bottom: 15px;">📝 모범 답안 (Model Solution)</h2>
                     <div style="background: #fffbeb; border: 1px solid #fde68a; padding: 20px; border-radius: 12px; font-family: monospace; white-space: pre-wrap; font-size: 14px; color: #92400e; line-height: 1.8;">
                        ${result.corrections}
                     </div>
                </div>
            ` : '';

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
    <title>${workbookContent.studentName} 학생 수리논술 분석 보고서</title>
    <style>
        @import url('https://cdn.jsdelivr.net/gh/orioncactus/pretendard/dist/web/static/pretendard.css');
        body { font-family: 'Pretendard', sans-serif; max-width: 800px; margin: 0 auto; padding: 40px; line-height: 1.6; color: #333; background-color: #f9fafb; }
        .container { background: white; padding: 40px; border-radius: 20px; box-shadow: 0 10px 30px rgba(0,0,0,0.05); }
        h1 { color: #4338ca; border-bottom: 2px solid #e0e7ff; padding-bottom: 20px; margin-bottom: 30px; font-size: 24px; font-weight: 800; }
        h2 { color: #1e293b; font-size: 18px; font-weight: 700; margin-top: 40px; margin-bottom: 15px; border-left: 5px solid #6366f1; padding-left: 12px; }
        .info-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 15px; background: #f8fafc; padding: 20px; border-radius: 12px; margin-bottom: 40px; border: 1px solid #e2e8f0; }
        .info-item { display: flex; flex-direction: column; }
        .info-label { font-size: 12px; color: #64748b; font-weight: 700; text-transform: uppercase; }
        .info-value { font-size: 16px; color: #0f172a; font-weight: 600; }
        
        .score-card { background: linear-gradient(135deg, #4f46e5 0%, #4338ca 100%); color: white; padding: 30px; border-radius: 16px; text-align: center; margin-bottom: 30px; }
        .score-val { font-size: 48px; font-weight: 900; line-height: 1; }
        .score-max { font-size: 18px; opacity: 0.8; font-weight: 500; }

        table { width: 100%; border-collapse: collapse; margin-top: 10px; border-radius: 8px; overflow: hidden; border: 1px solid #e2e8f0; }
        th, td { padding: 12px 16px; text-align: left; border-bottom: 1px solid #e2e8f0; }
        th { background: #f1f5f9; color: #475569; font-weight: 700; font-size: 14px; }
        td { background: white; font-size: 14px; color: #334155; }
        
        .tag { display: inline-block; padding: 4px 10px; border-radius: 99px; font-size: 12px; font-weight: 700; margin-right: 6px; margin-bottom: 6px; }
        .tag-red { background: #fef2f2; color: #dc2626; border: 1px solid #fecaca; }
        .tag-blue { background: #eff6ff; color: #2563eb; border: 1px solid #dbeafe; }

        .box { padding: 20px; border-radius: 12px; font-size: 15px; margin-bottom: 15px; }
        .box-blue { background: #f0f9ff; border: 1px solid #bae6fd; color: #0369a1; }
        .box-yellow { background: #fffbeb; border: 1px solid #fde68a; color: #92400e; }
        .box-gray { background: #f8fafc; border: 1px solid #e2e8f0; color: #475569; }

        .problem-card { border: 1px solid #e2e8f0; border-radius: 12px; padding: 20px; margin-bottom: 20px; background: white; }
        .problem-q { font-weight: 700; color: #1e293b; margin-bottom: 10px; font-size: 15px; }
        .problem-a { font-size: 14px; color: #475569; background: #f1f5f9; padding: 10px; rounded-lg: 8px; }

        .footer { margin-top: 50px; text-align: center; color: #94a3b8; font-size: 12px; border-top: 1px solid #e2e8f0; padding-top: 20px; }
    </style>
</head>
<body>
    <div class="container">
        <h1>📑 수리논술 AI 분석 보고서</h1>

        <div class="info-grid">
            <div class="info-item">
                <span class="info-label">학생 이름</span>
                <span class="info-value">${workbookContent.studentName}</span>
            </div>
            <div class="info-item">
                <span class="info-label">분석 일시</span>
                <span class="info-value">${new Date().toLocaleDateString()}</span>
            </div>
            <div class="info-item">
                <span class="info-label">대학 / 연도</span>
                <span class="info-value">${selectedUniversity} ${selectedYear}</span>
            </div>
            <div class="info-item">
                <span class="info-label">문항 정보</span>
                <span class="info-value">${selectedProblemData?.problemNumber || "문항 1"}</span>
            </div>
        </div>

        <div class="score-card">
            <div class="score-val">${result.score}</div>
            <div class="score-max">/ ${result.maxScore} 점</div>
        </div>

        <h2>📊 1. 상세 채점 결과</h2>
        <table>
            <thead>
                <tr>
                    <th width="40%">평가 항목</th>
                    <th width="20%">배점</th>
                    <th width="20%">획득 점수</th>
                </tr>
            </thead>
            <tbody>
                ${detailedRows}
            </tbody>
        </table>

        ${deductionsHtml}

        <div style="margin-top: 30px;">
            ${goodPointsHtml}
            ${badPointsHtml}
        </div>

        ${correctionsHtml}

        <h2>🧩 2. 취약점 분석 (Weakness Analysis)</h2>
        <div class="box box-yellow">
            ${workbookContent.weaknessAnalysis}
        </div>
        <div>
            ${weakTopicsHtml}
        </div>

        <h2>📚 3. 핵심 개념 정리 (Concept Review)</h2>
        <div class="box box-blue">
            ${workbookContent.conceptReview}
        </div>

        <h2>🎯 4. 실전! 유사 변형 문제</h2>
        ${similarProblemsHtml}

        <h2>💬 5. 총평 (General Review)</h2>
        <div class="box box-gray">
            ${result.feedback}
        </div>

        <div class="footer">
            HaMa Essay Tutor AI Analysis Report | Generated by Gemini 2.0 Flash/Pro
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
