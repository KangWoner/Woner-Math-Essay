import { getAI, getGenerativeModel, SchemaType } from "firebase/ai";
import { app } from "../firebaseConfig";
import type { GradingResult, ProblemMetadata, FileData, WorkbookContent } from "../types";

// Helper to clean Base64 string (remove data URL header)
const cleanBase64 = (data: string): string => {
    if (data.includes('base64,')) {
        return data.split('base64,')[1];
    }
    return data;
};

// Initialize Vertex AI
// We use getAI here because the installed firebase package version (12.6.0) exports it as 'getAI'
// Cast app to any to bypass the Type definition mismatch in v12.6.0
const vertexAI = getAI(app as any);

export const searchMajors = async (university: string, keyword: string): Promise<string[]> => {
    // STRATEGY: Use Flash for simple search (Low Cost)
    // Update: 1.5 retired, using 2.0
    const model = getGenerativeModel(vertexAI, {
        model: "gemini-2.0-flash-exp",
        generationConfig: {
            responseMimeType: "application/json",
            responseSchema: {
                type: SchemaType.ARRAY,
                items: { type: SchemaType.STRING }
            }
        }
    });

    const prompt = `
    당신은 한국의 대학 입시 컨설턴트입니다.
    
    요청: "${university}"의 '약술형 논술' 전형으로 지원 가능한 학과를 찾아주세요.
    검색 키워드: "${keyword}" (키워드가 비어있다면, 해당 대학의 논술 전형 인기 학과 10개를 추천해주세요.)
    
    출력: 학과 이름들의 JSON 배열 (문자열 리스트)만 반환하세요.
    예시: ["컴퓨터공학과", "인공지능전공", "소프트웨어학과"]
  `;

    try {
        const result = await model.generateContent(prompt);
        const text = result.response.text();
        if (!text) return [];
        return JSON.parse(text);
    } catch (e) {
        console.error("Major search error:", e);
        return [];
    }
};

export const gradeSubmission = async (
    solutionFiles: FileData[],
    metadata: ProblemMetadata,
    modelName: string = "gemini-2.0-flash-exp" // Default
): Promise<GradingResult> => {
    // STRATEGY: Use Pro model for Grading (High Complexity)
    // Update: gemini-1.5 models retired (Sep 2025). Using gemini-2.0-flash-exp by default

    // Map "gemini-3.0-pro" and retired "gemini-1.5-pro" to the latest working model
    let actualModelName = modelName;
    if (modelName === "gemini-3.0-pro" || modelName === "gemini-1.5-pro" || modelName === "gemini-3.0-flash") {
        actualModelName = "gemini-2.0-flash-exp"; // 1.5 is retired. 2.0 Flash is the successor/best available.
    }

    const model = getGenerativeModel(vertexAI, {
        model: actualModelName,
        generationConfig: {
            responseMimeType: "application/json",
            responseSchema: {
                type: SchemaType.OBJECT,
                properties: {
                    score: { type: SchemaType.INTEGER },
                    maxScore: { type: SchemaType.INTEGER, description: "보통 문항당 10점 또는 15점 만점" },
                    detailedScores: {
                        type: SchemaType.ARRAY,
                        description: "채점 기준별 상세 점수",
                        items: {
                            type: SchemaType.OBJECT,
                            properties: {
                                category: { type: SchemaType.STRING },
                                score: { type: SchemaType.INTEGER },
                                maxScore: { type: SchemaType.INTEGER }
                            }
                        }
                    },
                    feedback: { type: SchemaType.STRING, description: "전체적인 총평 (한국어) - 학생에게 격려와 구체적인 조언을 포함하여 길게 작성하세요." },
                    deductions: { type: SchemaType.ARRAY, items: { type: SchemaType.STRING }, description: "감점 사유 리스트" },
                    subProblemDetails: {
                        type: SchemaType.ARRAY,
                        description: "각 소문항별 상세 평가 (예: 1-1, 1-2 등)",
                        items: {
                            type: SchemaType.OBJECT,
                            properties: {
                                questionId: { type: SchemaType.STRING, description: "문항 번호 (예: 1-1 (1))" },
                                score: { type: SchemaType.INTEGER },
                                maxScore: { type: SchemaType.INTEGER },
                                strengths: { type: SchemaType.ARRAY, items: { type: SchemaType.STRING }, description: "해당 문항의 강점 (잘한 점)" },
                                weaknesses: { type: SchemaType.ARRAY, items: { type: SchemaType.STRING }, description: "해당 문항의 약점 (보완할 점)" }
                            }
                        }
                    },
                    weakTopics: { type: SchemaType.ARRAY, items: { type: SchemaType.STRING }, description: "부족한 수학 개념 리스트" },
                    corrections: { type: SchemaType.STRING, description: "올바른 풀이 및 모범 답안 (LaTeX 수식 사용, 단계별 작성)" },

                    // Premium Feedback
                    feedbackDetailed: {
                        type: SchemaType.OBJECT,
                        properties: {
                            layoutAdvice: { type: SchemaType.ARRAY, items: { type: SchemaType.STRING }, description: "답안 가독성, 서술 구조, 여백 활용 등에 대한 구체적인 조언 (3~4줄)" },
                            conceptDefinitions: { type: SchemaType.ARRAY, items: { type: SchemaType.STRING }, description: "학생이 오개념을 가지고 있거나 모호하게 사용한 용어에 대한 명확한 정의 (예: '평균값 정리의 정확한 조건')" }
                        }
                    }
                }
            }
        }
    }, { timeout: 180000 }); // Increase timeout to 3 minutes for heavy video processing

    // Build content parts
    const parts: any[] = [];

    // 1. Problem File (Optional)
    if (metadata.problemFile) {
        parts.push({ text: "참고: 문제 이미지/PDF 입니다." });
        parts.push({ inlineData: { mimeType: metadata.problemFile.mimeType, data: cleanBase64(metadata.problemFile.data) } });
    }

    // 2. Criteria File (Optional)
    if (metadata.criteriaFile) {
        parts.push({ text: "참고: 채점 기준표(배점) 이미지/PDF 입니다." });
        parts.push({ inlineData: { mimeType: metadata.criteriaFile.mimeType, data: cleanBase64(metadata.criteriaFile.data) } });
    }

    // 3. Video Explanation (Optional - High Value)
    if (metadata.videoFile) {
        parts.push({ text: "★ 중요 ★ [학생 설명 동영상]: 학생이 직접 자신의 풀이를 설명하는 영상입니다. 이 영상을 듣고 학생이 개념을 명확히 이해하고 있는지 판단하세요." });
        parts.push({ inlineData: { mimeType: metadata.videoFile.mimeType, data: cleanBase64(metadata.videoFile.data) } });
    }

    // 4. Solution Files (Required)
    parts.push({ text: "채점 대상: 학생의 답안지입니다. 이 답안을 위 문제와 채점 기준에 따라 채점해주세요." });
    solutionFiles.forEach((file, index) => {
        parts.push({ text: `답안지 파일 #${index + 1}` });
        parts.push({ inlineData: { mimeType: file.mimeType, data: cleanBase64(file.data) } });
    });

    const prompt = `
    당신은 대한민국 '약술형 논술' 수학 시험 전문 수석 채점관입니다. 이것은 최고급 프리미엄 학습 관리 서비스입니다.
    
    컨텍스트:
    - 대학: ${metadata.university}
    - 연도: ${metadata.year}
    - 문제 번호: ${metadata.problemNumber} (${metadata.unit})

    [중요] **채점 기준표(해설지)**가 제공되었다면, 그 해설지의 풀이 방법과 답을 **절대적인 기준**으로 삼으세요.
    학생의 답안이 해설지의 핵심 논리를 따르고 있는지 비교 분석해야 합니다.

    임무:
    1. 학생의 답안을 메타인지적으로 분석하여 매우 상세하게 채점하세요.
    2. [동영상 분석]: 학생의 설명 영상을 청취하고(제공된 경우), 학생이 단순히 공식을 암기했는지 아니면 원리를 '진짜' 이해했는지 판단하여 피드백에 포함하세요.
    3. [채점 상세 기준]: 점수를 다음 4가지 기준으로 상세하게 나누어 평가하세요:
       - **문제 이해 및 분석 (20%)**: 문제의 출제 의도를 파악하고 조건을 정확히 해석했는가?
       - **개념 및 원리 적용 (40%)**: 적절한 수학적 개념을 선택하고 올바르게 적용했는가?
       - **논리적 전개 및 풀이 과정 (20%)**: 비약 없이 논리적으로 서술되었는가? 수학적 기호 사용이 정확한가?
       - **정답 도출 및 정확성 (20%)**: 계산 실수 없이 정확한 답을 도출했는가?

    4. [프리미엄 피드백 생성 규칙 - 매우 중요]:
       - **탁월한 점 (Strengths)**: 단순히 "답이 맞았다"가 아니라, 학생의 "창의적인 접근", "논리적 간결함", "정의에 입각한 서술" 등 구체적인 수학적 강점을 찾아내어 칭찬하세요.
       - **학습이 필요한 개념 (Concepts for Study)**: 학생이 틀린 부분에서 드러난 부족한 수학 개념(예: "부분적분법", "조건부확률", "평균값 정리")을 구체적으로 명시하고, 왜 복습이 필요한지 설명하세요.
       - **총평 (General Review)**: 학생의 답안을 통해 보이는 수학적 습관(예: 계산을 서두름, 정의보다 공식 암기에 의존 등)을 진단하고, 앞으로의 학습 방향을 제시하는 고품질의 멘토링 코멘트를 작성하세요.
       - **답안 가독성 (Layout Advice)**: 글씨체, 수식의 정렬, 줄바꿈, 그래프 활용 등 답안의 전달력을 높이기 위한 구체적인 조언을 제공하세요.
       - **용어 정의 (Definitions)**: 학생이 풀이에서 사용한 핵심 용어 중 정확한 정의가 필요한 개념 1~2개를 선정하여 교과서적인 명확한 정의를 제시하세요.

    5. 올바른 풀이 과정(모범 답안)을 LaTeX 수식을 사용하여 단계별로 상세히 제시하세요.
    
    JSON 형식으로 반환하세요.
  `;
    parts.push({ text: prompt });

    try {
        const result = await model.generateContent({ contents: [{ role: 'user', parts: parts }] });
        const text = result.response.text();

        if (!text) throw new Error("No response from AI");

        // Clean Markdown code blocks if present
        const cleanText = text.replace(/```json/g, '').replace(/```/g, '').trim();
        return JSON.parse(cleanText) as GradingResult;
    } catch (error) {
        console.error("Grading error detailed:", error);
        if (error instanceof Error) {
            console.error("Error message:", error.message);
            console.error("Error stack:", error.stack);
        }
        throw error;
    }
};

// --------------------------------------------------------------------------
// Feature: Personalized Workbook Generation
// --------------------------------------------------------------------------
export const generateWorkbook = async (
    originalProblem: ProblemMetadata,
    gradingResult: GradingResult,
    studentName: string
): Promise<WorkbookContent> => {
    // Increase timeout to 3 minutes (180000ms)
    // Cast app to any to fix Type mismatch with firebase/ai v12.6.0
    const model = getGenerativeModel(app as any, {
        model: "gemini-2.0-flash-exp",
        systemInstruction: "You are an expert math tutor creating a personalized 'Wrong Answer Note' (오답노트) for a student.",
    }, { timeout: 180000 });

    const prompt = `
    학생 행동 분석:
    - 이름: ${studentName || "학생"}
    - 학교/학년: ${originalProblem.university} ${originalProblem.year}
    - 문제: ${originalProblem.unit} (${originalProblem.problemNumber})
    - 틀린 이유/피드백: ${gradingResult.feedback}

    임무:
    1. 이 학생이 왜 이 문제를 틀렸는지 분석하여 '약점 분석'을 작성하세요.
    2. 이 문제를 풀기 위해 꼭 필요한 '핵심 개념 복습'을 작성하세요.
    3. 이 문제와 유사한 난이도와 유형의 '변형 문제' 3개를 만드세요.
       - 각 문제는 문제(question), 풀이(solution), 정답(answer)으로 구성되어야 합니다.
    
    출력 형식 (JSON):
    {
        "title": "${originalProblem.university} ${originalProblem.year} - ${originalProblem.unit} 오답노트",
        "studentName": "${studentName}",
        "weaknessAnalysis": "...",
        "conceptReview": "...",
        "similarProblems": [
            { "question": "...", "solution": "...", "answer": "..." },
            { "question": "...", "solution": "...", "answer": "..." },
            { "question": "...", "solution": "...", "answer": "..." }
        ]
    }
  `;

    try {
        const result = await model.generateContent({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: "application/json" }
        });

        const text = result.response.text();
        return JSON.parse(text) as WorkbookContent;
    } catch (error) {
        console.error("Workbook Gen Error:", error);
        throw error;
    }
};
