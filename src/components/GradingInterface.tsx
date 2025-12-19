
import React, { useState } from 'react';
import ProblemSelector from './ProblemSelector';
import type { ExamProblem } from '../services/firestoreService';
import { gradeSubmission } from '../services/geminiService';
import type { GradingResult, FileData, ProblemMetadata } from '../types';

const GradingInterface: React.FC = () => {
    const [selectedProblem, setSelectedProblem] = useState<ExamProblem | null>(null);
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);
    const [solutionFile, setSolutionFile] = useState<File | null>(null);
    const [gradingResult, setGradingResult] = useState<GradingResult | null>(null);
    const [loading, setLoading] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);

    // Convert File to FileData (base64) for API
    const fileToFileData = async (file: File): Promise<FileData> => {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => {
                resolve({
                    mimeType: file.type,
                    data: reader.result as string
                });
            };
            reader.onerror = reject;
            reader.readAsDataURL(file);
        });
    };

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            const file = e.target.files[0];
            setSolutionFile(file);
            setPreviewUrl(URL.createObjectURL(file));
        }
    };

    const handleGrade = async () => {
        if (!selectedProblem || !solutionFile) return;

        setLoading(true);
        setError(null);
        try {
            const studentFileData = await fileToFileData(solutionFile);

            // Fetch Reference Problem/Criteria images if valid URLs (for now assuming simple string pass or fetch)
            // Note: In a real app, you might need to fetch the image blob from the URL to pass to Gemini
            // if Gemini expects base64. 
            // Our geminiService expects FileData (base64).
            // For this Prototype, let's assume we pass metadata and potentially fetch the URL content here or 
            // inside the service.
            // *Correction*: geminiService uses `metadata.problemFile` optionally. 
            // Let's stick thereto just passing the metadata text for now unless we implement URL->Blob->Base64 fetching.

            // Build Metadata
            const meta: ProblemMetadata = {
                university: selectedProblem.university,
                year: selectedProblem.year,
                unit: selectedProblem.examName,
                problemNumber: selectedProblem.problemNumber,
                // We're omitting problemFile/criteriaFile binary data for now to keep it simple 
                // unless we implement the fetch.
            };

            const result = await gradeSubmission([studentFileData], meta);
            setGradingResult(result);

        } catch (err: any) {
            console.error(err);
            setError(err.message || "채점 중 오류가 발생했습니다.");
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="container mx-auto p-4 max-w-7xl">
            <header className="mb-8 text-center">
                <h1 className="text-3xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-blue-600 to-purple-600">
                    Premium Math Essay Grading
                </h1>
                <p className="text-gray-500 mt-2">1:1 맞춤형 논술 첨삭 및 학습 관리 시스템</p>
            </header>

            <ProblemSelector onProblemSelected={setSelectedProblem} />

            {selectedProblem && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                    {/* Left: Problem & Reference */}
                    <div className="space-y-6">
                        <div className="bg-white p-6 rounded-lg shadow-md">
                            <h3 className="text-lg font-bold mb-4">2. 문제 확인</h3>

                            {/* Problem Image Viewer or Link */}
                            {selectedProblem.problemUrl ? (
                                <div className="border border-gray-200 rounded p-2">
                                    <img src={selectedProblem.problemUrl} alt="Problem" className="w-full h-auto max-h-[500px] object-contain" />
                                </div>
                            ) : (
                                <div className="bg-gray-100 p-8 text-center rounded text-gray-400">문제 이미지 없음</div>
                            )}

                            {selectedProblem.videoUrl && (
                                <div className="mt-4">
                                    <h4 className="font-semibold mb-2">해설 강의</h4>
                                    <a href={selectedProblem.videoUrl} target="_blank" rel="noreferrer" className="text-blue-500 hover:underline">
                                        강의 영상 보기 &rarr;
                                    </a>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Right: Student Upload & Grading */}
                    <div className="space-y-6">
                        <div className="bg-white p-6 rounded-lg shadow-md">
                            <h3 className="text-lg font-bold mb-4">3. 답안 제출 및 채점</h3>

                            <div className="mb-4">
                                <label className="block text-sm font-medium text-gray-700 mb-2">내 풀이 찍어서 올리기</label>
                                <input
                                    type="file"
                                    accept="image/*"
                                    onChange={handleFileChange}
                                    className="block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
                                />
                            </div>

                            {previewUrl && (
                                <div className="mb-4 relative group">
                                    <img src={previewUrl} alt="Preview" className="w-full h-48 object-cover rounded border" />
                                </div>
                            )}

                            <button
                                onClick={handleGrade}
                                disabled={loading || !solutionFile}
                                className={`w-full py-3 px-4 rounded-lg text-white font-bold text-lg transition-colors shadow-lg
                                    ${loading || !solutionFile
                                        ? 'bg-gray-300 cursor-not-allowed'
                                        : 'bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700'
                                    }`}
                            >
                                {loading ? 'AI 채점 중 (약 30초)...' : 'AI 프리미엄 채점 시작'}
                            </button>

                            {error && <div className="mt-4 p-4 bg-red-50 text-red-600 rounded">{error}</div>}
                        </div>
                    </div>
                </div>
            )}

            {/* Result Section */}
            {gradingResult && (
                <div className="mt-12 bg-white rounded-xl shadow-2xl overflow-hidden border border-gray-100">
                    <div className="bg-gradient-to-r from-gray-900 to-gray-800 p-6 text-white flex justify-between items-center">
                        <div>
                            <h2 className="text-2xl font-bold">채점 결과 보고서</h2>
                            <p className="text-gray-400 text-sm mt-1">{selectedProblem?.university} {selectedProblem?.year}</p>
                        </div>
                        <div className="text-right">
                            <div className="text-sm text-gray-400">총점</div>
                            <div className="text-4xl font-black text-yellow-400">{gradingResult.score} <span className="text-lg text-white">/ {gradingResult.maxScore}</span></div>
                        </div>
                    </div>

                    <div className="p-8 grid grid-cols-1 md:grid-cols-2 gap-8">
                        {/* Summary Card */}
                        <div className="col-span-1 md:col-span-2 bg-indigo-50 p-6 rounded-xl border border-indigo-100">
                            <h3 className="font-bold text-indigo-900 mb-2">👑 총평 (General Review)</h3>
                            <p className="text-gray-800 whitespace-pre-wrap leading-relaxed">{gradingResult.feedback}</p>
                        </div>

                        {/* Detailed Scores Table */}
                        <div className="bg-white p-6 rounded-xl border border-gray-100 shadow-sm">
                            <h3 className="font-bold text-gray-900 mb-4 border-b pb-2">상세 득점 현황</h3>
                            <div className="space-y-3">
                                {gradingResult.detailedScores?.map((ds, idx) => (
                                    <div key={idx} className="flex justify-between items-center">
                                        <span className="text-gray-600">{ds.category}</span>
                                        <span className="font-semibold text-gray-900">{ds.score} / {ds.maxScore}</span>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* Weak Concepts */}
                        <div className="bg-white p-6 rounded-xl border border-gray-100 shadow-sm">
                            <h3 className="font-bold text-gray-900 mb-4 border-b pb-2">⚡ 학습이 필요한 개념 (Weak Concepts)</h3>
                            <div className="flex flex-wrap gap-2">
                                {gradingResult.weakTopics && gradingResult.weakTopics.length > 0 ? (
                                    gradingResult.weakTopics.map((topic, i) => (
                                        <span key={i} className="px-3 py-1 bg-red-100 text-red-700 rounded-full text-sm font-medium">#{topic}</span>
                                    ))
                                ) : (
                                    <span className="text-gray-400 italic">특별한 약점이 발견되지 않았습니다. 훌륭합니다!</span>
                                )}
                            </div>
                        </div>

                        {/* Correction/Model Answer */}
                        <div className="col-span-1 md:col-span-2 bg-gray-50 p-6 rounded-xl border border-gray-200">
                            <h3 className="font-bold text-gray-900 mb-4 border-b pb-2">📝 모범 답안 (Model Answer)</h3>
                            {/* Note: In a real app, use a MathJax/KaTeX renderer here. For now, we display raw or assume handled by parent */}
                            <div className="prose max-w-none text-gray-800 whitespace-pre-wrap font-serif">
                                {gradingResult.corrections}
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default GradingInterface;
