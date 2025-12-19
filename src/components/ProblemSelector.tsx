
import React, { useState, useEffect } from 'react';
import { getUniversities, getYearsForUniversity, getProblems } from '../services/firestoreService';
import type { ExamProblem } from '../services/firestoreService';

interface ProblemSelectorProps {
    onProblemSelected: (problem: ExamProblem) => void;
}

const ProblemSelector: React.FC<ProblemSelectorProps> = ({ onProblemSelected }) => {
    const [universities, setUniversities] = useState<string[]>([]);
    const [selectedUni, setSelectedUni] = useState<string>('');

    const [years, setYears] = useState<string[]>([]);
    const [selectedYear, setSelectedYear] = useState<string>('');

    const [problems, setProblems] = useState<ExamProblem[]>([]);

    const [loading, setLoading] = useState<boolean>(false);

    // Initial Load: Get Universities
    useEffect(() => {
        const fetchUnis = async () => {
            const unis = await getUniversities();
            setUniversities(unis);
        };
        fetchUnis();
    }, []);

    // When University changes, fetch Years
    useEffect(() => {
        if (selectedUni) {
            setLoading(true);
            getYearsForUniversity(selectedUni).then(fetchedYears => {
                setYears(fetchedYears);
                setLoading(false);
                setSelectedYear('');
                setProblems([]);
            });
        }
    }, [selectedUni]);

    // When Year changes, fetch Problems
    useEffect(() => {
        if (selectedUni && selectedYear) {
            setLoading(true);
            getProblems(selectedUni, selectedYear).then(fetchedProblems => {
                setProblems(fetchedProblems);
                setLoading(false);
            });
        }
    }, [selectedUni, selectedYear]);

    return (
        <div className="bg-white p-6 rounded-lg shadow-md mb-6">
            <h2 className="text-xl font-bold mb-4 text-gray-800">1. 학습할 문제 선택</h2>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* University Select */}
                <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">대학교</label>
                    <select
                        className="w-full border border-gray-300 rounded-md p-2 focus:ring-blue-500 focus:border-blue-500"
                        value={selectedUni}
                        onChange={(e) => setSelectedUni(e.target.value)}
                    >
                        <option value="">대학 선택</option>
                        {universities.map(uni => (
                            <option key={uni} value={uni}>{uni}</option>
                        ))}
                    </select>
                </div>

                {/* Year Select */}
                <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">학년도</label>
                    <select
                        className="w-full border border-gray-300 rounded-md p-2 focus:ring-blue-500 focus:border-blue-500 disabled:bg-gray-100"
                        value={selectedYear}
                        onChange={(e) => setSelectedYear(e.target.value)}
                        disabled={!selectedUni}
                    >
                        <option value="">연도 선택</option>
                        {years.map(year => (
                            <option key={year} value={year}>{year}학년도</option>
                        ))}
                    </select>
                </div>

                {/* Problem Select */}
                <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">문항 선택</label>
                    <select
                        className="w-full border border-gray-300 rounded-md p-2 focus:ring-blue-500 focus:border-blue-500 disabled:bg-gray-100"
                        onChange={(e) => {
                            const problem = problems.find(p => p.id === e.target.value);
                            if (problem) onProblemSelected(problem);
                        }}
                        disabled={!selectedYear || problems.length === 0}
                    >
                        <option value="">문제 선택</option>
                        {problems.map(problem => (
                            <option key={problem.id} value={problem.id}>
                                {problem.examName} - 문항 {problem.problemNumber}
                            </option>
                        ))}
                    </select>
                </div>
            </div>

            {loading && <div className="mt-2 text-sm text-blue-600">데이터 불러오는 중...</div>}

            {/* Fallback Message for empty data */}
            {!loading && selectedUni && selectedYear && problems.length === 0 && (
                <div className="mt-4 p-3 bg-yellow-50 text-yellow-700 text-sm rounded">
                    해당 연도의 문제가 등록되지 않았습니다. (Firebase에 데이터를 추가해주세요)
                </div>
            )}
        </div>
    );
};

export default ProblemSelector;
