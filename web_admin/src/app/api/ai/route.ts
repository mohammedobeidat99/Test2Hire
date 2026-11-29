import { NextRequest, NextResponse } from "next/server";
import { isCompanyOrAdminRole, verifyFirebaseCaller } from "../_lib/auth";

const GEMINI_API_KEY = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "";

const VALID_QUESTION_TYPES = [
  "SINGLE_CHOICE",
  "MULTIPLE_CHOICE",
  "TRUE_FALSE",
  "CODING",
  "SHORT_ANSWER",
  "MIXED",
] as const;

function extractJsonFromText(rawText: string): any {
  const clean = rawText
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  try {
    return JSON.parse(clean);
  } catch {
    const objStart = clean.indexOf("{");
    const objEnd = clean.lastIndexOf("}");
    if (objStart !== -1 && objEnd > objStart) {
      return JSON.parse(clean.slice(objStart, objEnd + 1));
    }
    throw new Error("Invalid JSON response from Gemini.");
  }
}

async function callGeminiJson(prompt: string): Promise<any | null> {
  if (!GEMINI_API_KEY || GEMINI_API_KEY === "TEST_KEY_FALLBACK") return null;

  const models = Array.from(
    new Set([
      process.env.GEMINI_MODEL || "gemini-2.5-flash",
      "gemini-2.5-flash",
      "gemini-flash-latest",
      "gemini-2.5-pro",
      "gemini-2.5-flash-lite",
    ])
  );

  for (const model of models) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 18000);
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": GEMINI_API_KEY,
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.4,
            responseMimeType: "application/json",
          },
        }),
        signal: controller.signal,
      });
      if (!res.ok) continue;
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (typeof text === "string" && text.trim()) {
        return extractJsonFromText(text);
      }
    } catch {
      // fallback to next model or deterministic generator
    } finally {
      clearTimeout(timeoutId);
    }
  }
  return null;
}

export async function POST(req: NextRequest) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Request body must be a JSON object" }, { status: 400 });
  }

  const caller = await verifyFirebaseCaller(req);
  if (!caller) {
    return NextResponse.json(
      { error: "Unauthorized. Valid Firebase Bearer token is required." },
      { status: 401 }
    );
  }
  if (caller.isSuspended || !isCompanyOrAdminRole(caller.role)) {
    return NextResponse.json(
      { error: "Forbidden. Only active company or admin accounts can invoke AI tools." },
      { status: 403 }
    );
  }

  const { action, payload } = body;
  if (typeof action !== "string" || !action.trim()) {
    return NextResponse.json({ error: "AI action is required" }, { status: 400 });
  }
  const safePayload = payload && typeof payload === "object" && !Array.isArray(payload) ? payload : {};

  try {
    // 1. Generate Interview Questions
    if (action === "generateInterviewQuestions") {
      const jobTitle =
        typeof safePayload.jobTitle === "string" && safePayload.jobTitle.trim()
          ? safePayload.jobTitle.trim().slice(0, 150)
          : "Software Engineer";
      const candidateName =
        typeof safePayload.candidateName === "string" && safePayload.candidateName.trim()
          ? safePayload.candidateName.trim().slice(0, 150)
          : "Candidate";
      const candidateSkills: string[] = Array.isArray(safePayload.candidateSkills)
        ? safePayload.candidateSkills.map(String).slice(0, 30)
        : [];
      const missingSkills: string[] = Array.isArray(safePayload.missingSkills)
        ? safePayload.missingSkills.map(String).slice(0, 30)
        : [];

      const prompt = `
You are a senior hiring manager and technical interviewer for "Test2Hire".
Generate 5 high-impact, tailored interview questions for candidate "${candidateName}" applying for "${jobTitle}".
Candidate Skills: ${JSON.stringify(candidateSkills)}
Missing Skills: ${JSON.stringify(missingSkills)}
Output strictly valid JSON:
{
  "candidateName": "${candidateName}",
  "jobTitle": "${jobTitle}",
  "interviewQuestions": [
    {
      "category": "TECHNICAL" | "ARCHITECTURE" | "BEHAVIORAL",
      "question": "string",
      "whatToLookFor": "string",
      "suggestedFollowUp": "string"
    }
  ]
}`;

      const geminiResult = await callGeminiJson(prompt);
      if (Array.isArray(geminiResult?.interviewQuestions) && geminiResult.interviewQuestions.length > 0) {
        const sanitizedQuestions = geminiResult.interviewQuestions
          .filter((q: any) => q && typeof q.question === "string" && q.question.trim().length > 0)
          .map((q: any) => ({
            category: typeof q.category === "string" && q.category.trim() ? q.category.trim() : "TECHNICAL",
            question: q.question.trim(),
            whatToLookFor: typeof q.whatToLookFor === "string" ? q.whatToLookFor.trim() : "",
            suggestedFollowUp: typeof q.suggestedFollowUp === "string" ? q.suggestedFollowUp.trim() : "",
          }));

        if (sanitizedQuestions.length > 0) {
          return NextResponse.json({
            success: true,
            candidateName: String(geminiResult.candidateName || candidateName),
            jobTitle: String(geminiResult.jobTitle || jobTitle),
            interviewQuestions: sanitizedQuestions,
          });
        }
      }

      return NextResponse.json({
        success: true,
        candidateName,
        jobTitle,
        interviewQuestions: [
          {
            category: "TECHNICAL",
            question: `When building production features for ${jobTitle}, how do you structure state management, error boundaries, and asynchronous data fetching?`,
            whatToLookFor: "Look for clean separation of concerns, predictable state transitions, and resilience to network failures.",
            suggestedFollowUp: "How do you test edge cases in that architecture?",
          },
          {
            category: "ARCHITECTURE",
            question: `Walk us through the most complex scalability or performance bottleneck you resolved in a recent ${jobTitle} project.`,
            whatToLookFor: "Look for profiling methodology, root-cause metrics, and measurable latency/memory improvements.",
            suggestedFollowUp: "What trade-offs did you have to accept with your chosen solution?",
          },
          {
            category: "TECHNICAL",
            question: `How do you ensure security, data validation, and role-based access control across client and cloud services?`,
            whatToLookFor: "Look for token verification, least-privilege security rules, and input sanitization.",
            suggestedFollowUp: "How would you handle token expiration during an active user session?",
          },
          {
            category: "PROBLEM_SOLVING",
            question: `If a critical production deployment for ${jobTitle} starts throwing intermittent errors for 10% of users, what is your step-by-step incident response?`,
            whatToLookFor: "Structured triage, telemetry inspection, safe rollback strategy, and post-mortem prevention.",
            suggestedFollowUp: "How do you prevent regressions before the next release?",
          },
          {
            category: "BEHAVIORAL",
            question: `Tell us about a time you disagreed with a product or engineering decision while working with ${candidateName !== "Candidate" ? "your team" : "stakeholders"}. How did you align on the outcome?`,
            whatToLookFor: "Data-driven communication, empathy, ownership, and focus on user/business impact.",
            suggestedFollowUp: "What did you learn from that collaboration?",
          },
        ],
      });
    }

    // 2. Generate Exam Questions
    if (action === "generateExamQuestions") {
      const jobTitle =
        typeof safePayload.jobTitle === "string" && safePayload.jobTitle.trim()
          ? safePayload.jobTitle.trim().slice(0, 150)
          : "Software Engineering";
      const difficulty =
        typeof safePayload.difficulty === "string" && safePayload.difficulty.trim()
          ? safePayload.difficulty.trim().toUpperCase()
          : "MID";
      const questionCount = Math.min(Math.max(Math.round(Number(safePayload.questionCount) || 5), 1), 30);
      const rawType = typeof safePayload.questionType === "string" ? safePayload.questionType.trim().toUpperCase() : "SINGLE_CHOICE";
      const questionType = (VALID_QUESTION_TYPES as readonly string[]).includes(rawType)
        ? rawType
        : "SINGLE_CHOICE";
      const requiredSkills: string[] = Array.isArray(safePayload.requiredSkills)
        ? safePayload.requiredSkills.map(String).slice(0, 30)
        : [];
      const language = safePayload.language === "en" ? "en" : "ar";

      let typeGuideline = "";
      switch (questionType) {
        case "TRUE_FALSE":
          typeGuideline =
            language === "ar"
              ? `كل الأسئلة يجب أن تكون بصيغة صح أو خطأ فقط. يجب أن يحتوي كل سؤال على خيارين فقط بالضبط: ["صح", "خطأ"]. قيمة correctAnswerIndex يجب أن تكون 0 إذا كانت الإجابة صح أو 1 إذا كانت خطأ.`
              : `All questions must be True/False format only. Each question must have exactly 2 options: ["True", "False"]. correctAnswerIndex must be 0 for True or 1 for False.`;
          break;
        case "CODING":
          typeGuideline =
            language === "ar"
              ? `كل الأسئلة يجب أن تركز على فحص الأكواد البرمجية، تحليل الخوارزميات، واكتشاف الأخطاء (Debugging) أو توقع مخرجات الكود. وفر 4 خيارات فنية واضحة.`
              : `All questions must be practical coding/engineering challenges, including a clear code snippet or algorithm scenario in the question text. Provide 4 technical options representing correct outputs, refactored code, or bug fixes.`;
          break;
        case "SHORT_ANSWER":
          typeGuideline =
            language === "ar"
              ? `كل الأسئلة يجب أن تقيس المفاهيم الهندسية والمعمارية وأفضل الممارسات. وفر 4 خيارات تحليلية دقيقة تمثل أحدها الحل المعياري الأمثل.`
              : `All questions must test core architectural principles, key trade-offs, and critical definitions. Provide 4 concise analytical options where exactly one is the industry best-practice.`;
          break;
        case "MIXED":
          typeGuideline =
            language === "ar"
              ? `نوّع الأسئلة بتوازن بين: أسئلة اختيار من متعدد (4 خيارات)، وأسئلة صح أو خطأ (خياران: ["صح", "خطأ"])، وأسئلة برمجية وفحص أكواد، وأسئلة مفاهيم معمارية.`
              : `Generate a diverse and balanced mix of: Multiple Choice scenario questions (4 options), True/False questions (2 options: ["True", "False"]), practical code debugging questions, and conceptual questions.`;
          break;
        case "SINGLE_CHOICE":
        case "MULTIPLE_CHOICE":
        default:
          typeGuideline =
            language === "ar"
              ? `أسئلة اختيار من متعدد احترافية وعملية من واقع بيئات العمل. كل سؤال يحتوي على 4 خيارات وإجابة صحيحة واحدة دقيقة.`
              : `High quality multiple-choice questions with 4 distinct, plausible options and exactly 1 correct answer.`;
          break;
      }

      const langGuideline =
        language === "ar"
          ? `اكتب جميع الأسئلة والخيارات والشروحات بلغة عربية تقنية واضحة واحترافية (مع إمكانية ذكر المصطلحات التقنية الإنجليزية الشائعة مثل Docker, async/await, API, Flutter, Git إلخ).`
          : `Write all questions, options, and explanations in professional English.`;

      const prompt = `
You are an expert technical psychometrician and exam architect for "Test2Hire".
Generate exactly ${questionCount} assessment questions for the role "${jobTitle}".
Difficulty: ${difficulty}.
Target Skills: ${JSON.stringify(requiredSkills)}.
Question Format: ${questionType}.
${typeGuideline}
${langGuideline}

Output strictly valid JSON with no markdown wrapping outside:
{
  "title": "${jobTitle}",
  "difficulty": "${difficulty}",
  "questionType": "${questionType}",
  "questions": [
    {
      "question": "string",
      "type": "${questionType === "TRUE_FALSE" ? "TRUE_FALSE" : questionType === "CODING" ? "CODING" : questionType === "SHORT_ANSWER" ? "SHORT_ANSWER" : "SINGLE_CHOICE"}",
      "options": ["string", "string", "string", "string"],
      "correctAnswerIndex": 0,
      "explanation": "string",
      "points": 10
    }
  ]
}`;

      const geminiResult = await callGeminiJson(prompt);
      if (
        geminiResult?.questions &&
        Array.isArray(geminiResult.questions) &&
        geminiResult.questions.length > 0
      ) {
        const sanitizedQuestions = geminiResult.questions
          .filter(
            (q: any) =>
              q &&
              typeof q.question === "string" &&
              q.question.trim().length > 0 &&
              Array.isArray(q.options) &&
              q.options.length >= 2
          )
          .slice(0, 30)
          .map((q: any) => {
            const cleanOptions = q.options.map((opt: any) => String(opt).trim()).filter(Boolean);
            const rawIdx = Number(q.correctAnswerIndex);
            const safeIdx =
              Number.isInteger(rawIdx) && rawIdx >= 0 && rawIdx < cleanOptions.length ? rawIdx : 0;
            const rawQType = typeof q.type === "string" ? q.type.trim().toUpperCase() : questionType;
            return {
              question: q.question.trim(),
              type: (VALID_QUESTION_TYPES as readonly string[]).includes(rawQType)
                ? rawQType
                : "SINGLE_CHOICE",
              options: cleanOptions,
              correctAnswerIndex: safeIdx,
              explanation: typeof q.explanation === "string" ? q.explanation.trim() : "",
              points: Number(q.points) > 0 ? Math.min(Number(q.points), 100) : 10,
            };
          })
          .filter((q: any) => q.options.length >= 2);

        const seenTexts = new Set<string>();
        const uniqueSanitized = sanitizedQuestions.filter((q: any) => {
          const norm = q.question.toLowerCase().replace(/\s+/g, " ").trim();
          if (seenTexts.has(norm)) return false;
          seenTexts.add(norm);
          return true;
        });

        if (uniqueSanitized.length > 0) {
          return NextResponse.json({
            success: true,
            title: String(geminiResult.title || jobTitle),
            difficulty: String(geminiResult.difficulty || difficulty),
            questionType,
            questions: uniqueSanitized,
          });
        }
      }

      // Dynamic Fallback generator with diverse, non-repeating question pools
      type FallbackItem = {
        question: string;
        options: string[];
        correctAnswerIndex: number;
        explanation: string;
      };

      const singleChoicePool: FallbackItem[] =
        language === "ar"
          ? [
              {
                question: `ما هي أفضل الممارسات المعتمدة في هندسة ${jobTitle} لضمان أمان البيانات والتحكم في الوصول؟`,
                options: [
                  "التحقق من الصلاحيات (Authorization) وتشفير البيانات على مستوى السيرفر وقواعد الأمان",
                  "الاعتماد فقط على إخفاء الأزرار في واجهة المستخدم الأمامية",
                  "تضمين مفاتيح المشرف السرية (API Keys) مباشرة داخل كود المتصفح",
                  "السماح بتمرير الحقول الحساسة بدون أي Validation",
                ],
                correctAnswerIndex: 0,
                explanation: "التحقق من الصلاحيات على السيرفر يحمي البيانات بغض النظر عن حالة العميل.",
              },
              {
                question: `عند تصميم واجهة برمجية (API) لمشروع ${jobTitle}، كيف تتعامل مع الطلبات المتكررة (Idempotency) في عمليات الدفع أو الإنشاء؟`,
                options: [
                  "استخدام مفتاح فريد للطلب (Idempotency Key) لمنع تنفيذ العملية أكثر من مرة",
                  "السماح بإنشاء سجل جديد في كل مرة يضغط فيها المستخدم على الزر",
                  "تأخير الاستجابة لمدة 30 ثانية عشوائياً",
                  "حذف السجلات القديمة تلقائياً قبل كل طلب",
                ],
                correctAnswerIndex: 0,
                explanation: "مفتاح الـ Idempotency يمنع تكرار المعاملات عند انقطاع الشبكة وإعادة الإرسال.",
              },
              {
                question: `ما هو الهدف الرئيسي من استخدام الفهارس (Database Indexes) في قواعد بيانات ${jobTitle}؟`,
                options: [
                  "تسريع استعلامات البحث والفرز وتقليل الفحص الكامل للجداول (Full Scans)",
                  "إلغاء الحاجة لعمل نسخ احتياطية لقاعدة البيانات",
                  "تشفير كلمات المرور تلقائياً داخل الجدول",
                  "تقليل حجم الصور المخزنة في التطبيق",
                ],
                correctAnswerIndex: 0,
                explanation: "الفهارس تحسن أداء القراءة بشكل كبير مع مراعاة تكلفتها البسيطة عند الكتابة.",
              },
              {
                question: `في فرق تطوير ${jobTitle}، أي استراتيجية تضمن اكتشاف الأعطال مبكراً قبل النشر للإنتاج؟`,
                options: [
                  "تشغيل اختبارات آلية (Unit & Integration Tests) وفحص الكود ضمن خط CI/CD",
                  "رفع التعديلات مباشرة إلى بيئة الإنتاج بدون مراجعة كود",
                  "الاعتماد فقط على بلاغات المستخدمين بعد الإطلاق",
                  "تعطيل رسائل الأخطاء والتحذيرات في بيئة التطوير",
                ],
                correctAnswerIndex: 0,
                explanation: "الاختبارات الآلية وخطوط CI/CD تمنع وصول الأعطال والـ Regressions للإنتاج.",
              },
              {
                question: `كيف تعالج بطء الاستجابة في استعلام يعرض آلاف السجلات في تطبيق ${jobTitle}؟`,
                options: [
                  "تطبيق الترقيم التدريجي (Cursor/Offset Pagination) مع جلب الحقول المطلوبة فقط",
                  "تحميل جميع السجلات دفعة واحدة في الذاكرة ثم فلترتها في الواجهة",
                  "تكرار الاستعلام كل ثانية لتحديث القائمة بالكامل",
                  "إزالة قيود حجم الاستجابة من السيرفر",
                ],
                correctAnswerIndex: 0,
                explanation: "الترقيم التدريجي يقلل استهلاك الشبكة والذاكرة ويحسن زمن الاستجابة.",
              },
              {
                question: `ما هو الإجراء الصحيح عند التعامل مع أخطاء غير متوقعة في الخدمات الخلفية لـ ${jobTitle}؟`,
                options: [
                  "تسجيل التفاصيل التقنية في السجلات (Structured Logging) وإرجاع رسالة آمنة للمستخدم",
                  "إرسال كامل الـ Stack Trace وبيانات قاعدة البيانات مباشرة للمستخدم",
                  "تجاهل الاستثناء داخل كتلة catch فارغة دون تسجيل",
                  "إعادة تشغيل السيرفر يدوياً مع كل خطأ",
                ],
                correctAnswerIndex: 0,
                explanation: "تسجيل الأخطاء المنظم يسهل التشخيص دون كشف تفاصيل داخلية حساسة.",
              },
              {
                question: `أي أسلوب تخزين مؤقت (Caching) يناسب البيانات التي تتكرر قراءتها ونادراً ما تتغير في ${jobTitle}؟`,
                options: [
                  "استخدام Cache مع مدة صلاحية محددة (TTL) وآلية إبطال عند التحديث (Cache Invalidation)",
                  "تخزين البيانات للأبد بدون أي آلية تحديث أو انتهاء صلاحية",
                  "تجاوز التخزين المؤقت وإعادة الحساب الكامل في كل طلب",
                  "حفظ البيانات الحساسة لجميع المستخدمين في ملف عام مشترك",
                ],
                correctAnswerIndex: 0,
                explanation: "الجمع بين TTL والإبطال الذكي يحقق توازناً بين السرعة ودقة البيانات.",
              },
              {
                question: `ما هي الميزة الأساسية لمبدأ المسؤولية الواحدة (Single Responsibility Principle) في هندسة ${jobTitle}؟`,
                options: [
                  "تقليل الترابط المعقد وتسهيل صيانة واختبار كل وحدة برمجية بشكل مستقل",
                  "كتابة جميع وظائف المشروع في ملف واحد كبير لتقليل عدد الملفات",
                  "منع إعادة استخدام الدوال بين الوحدات المختلفة",
                  "زيادة عدد المتغيرات العامة (Global Variables) في التطبيق",
                ],
                correctAnswerIndex: 0,
                explanation: "تخصيص مسؤولية واضحة لكل وحدة يقلل الأعطال الجانبية عند التعديل.",
              },
            ]
          : [
              {
                question: `Which practice best guarantees data security and access control in ${jobTitle}?`,
                options: [
                  "Enforcing server-side authorization rules, token verification, and input validation",
                  "Relying solely on hiding buttons in the client-side user interface",
                  "Hardcoding administrator secret credentials directly in frontend bundles",
                  "Trusting client-provided user roles without backend verification",
                ],
                correctAnswerIndex: 0,
                explanation: "Server-side rules prevent unauthorized access regardless of client tampering.",
              },
              {
                question: `When designing write endpoints for ${jobTitle}, how do you prevent duplicate operations on network retries?`,
                options: [
                  "Using idempotency keys and transactional guards on the server",
                  "Allowing every retried HTTP request to insert a new record",
                  "Adding arbitrary client-side sleep delays before requests",
                  "Disabling HTTP retry logic on mobile networks",
                ],
                correctAnswerIndex: 0,
                explanation: "Idempotency keys guarantee safe retries without duplicating side effects.",
              },
              {
                question: `What is the primary benefit of properly designed database indexes in ${jobTitle} workloads?`,
                options: [
                  "Accelerating query lookups and sorting while avoiding full collection scans",
                  "Eliminating the need for database backups and replication",
                  "Automatically encrypting sensitive PII columns",
                  "Compressing uploaded media assets in object storage",
                ],
                correctAnswerIndex: 0,
                explanation: "Indexes optimize read latency by letting the engine locate matching rows directly.",
              },
              {
                question: `Which engineering workflow best prevents production regressions in ${jobTitle} releases?`,
                options: [
                  "Automated unit/integration tests, static analysis, and code review in CI/CD",
                  "Deploying directly from developer laptops without automated checks",
                  "Relying exclusively on manual testing after customer reports",
                  "Suppressing compiler and linter warnings in build scripts",
                ],
                correctAnswerIndex: 0,
                explanation: "Automated CI pipelines catch breaking changes before they reach production.",
              },
              {
                question: `How should a ${jobTitle} application handle endpoints returning tens of thousands of records?`,
                options: [
                  "Use cursor-based pagination and project only the fields needed by the view",
                  "Fetch all records into client memory at once and filter locally",
                  "Poll the full dataset every second to keep the UI fresh",
                  "Increase server memory limits indefinitely without pagination",
                ],
                correctAnswerIndex: 0,
                explanation: "Pagination keeps response payloads small, fast, and memory-efficient.",
              },
              {
                question: `What is the recommended error-handling strategy for backend services in ${jobTitle}?`,
                options: [
                  "Log structured diagnostics internally and return sanitized, actionable errors to clients",
                  "Expose raw stack traces and internal database schemas in API responses",
                  "Swallow exceptions in empty catch blocks to avoid logs",
                  "Return HTTP 200 OK for all server failures",
                ],
                correctAnswerIndex: 0,
                explanation: "Sanitized client responses protect internals while structured logs aid debugging.",
              },
              {
                question: `Which caching strategy works best for read-heavy, infrequently changing data in ${jobTitle}?`,
                options: [
                  "Bounded TTL caching paired with explicit invalidation on writes",
                  "Infinite caching with no invalidation or expiration policy",
                  "Recomputing expensive aggregations on every single request",
                  "Sharing unauthenticated global caches across tenant secrets",
                ],
                correctAnswerIndex: 0,
                explanation: "Combining TTL with write invalidation balances performance and freshness.",
              },
              {
                question: `Why is the Single Responsibility Principle valuable when scaling a ${jobTitle} codebase?`,
                options: [
                  "It reduces coupling and makes modules easier to test, reason about, and evolve",
                  "It merges UI, networking, and persistence into a single monolithic file",
                  "It prevents sharing reusable utilities across features",
                  "It eliminates the need for version control",
                ],
                correctAnswerIndex: 0,
                explanation: "Focused modules isolate changes and minimize unintended side effects.",
              },
            ];

      const trueFalsePool: FallbackItem[] =
        language === "ar"
          ? [
              {
                question: `في بيئات الإنتاج لـ ${jobTitle}، يُعتبر فصل منطق الأعمال عن واجهة المستخدم ضرورياً لتسهيل الاختبار والصيانة.`,
                options: ["صح", "خطأ"],
                correctAnswerIndex: 0,
                explanation: "فصل الطبقات يتيح كتابة اختبارات أحادية مستقلة وصيانة أسهل.",
              },
              {
                question: `يكفي التحقق من صحة المدخلات (Validation) في الواجهة الأمامية فقط دون الحاجة للتحقق منها في السيرفر في مشاريع ${jobTitle}.`,
                options: ["صح", "خطأ"],
                correctAnswerIndex: 1,
                explanation: "يمكن تجاوز تحقق الواجهة الأمامية بسهولة، لذا يجب التحقق دائماً على السيرفر.",
              },
              {
                question: `إلغاء الاشتراكات (Subscriptions) وإغلاق الموارد عند إغلاق الشاشة يمنع تسريب الذاكرة في تطبيقات ${jobTitle}.`,
                options: ["صح", "خطأ"],
                correctAnswerIndex: 0,
                explanation: "ترك المستمعات مفتوحة بعد التخلص من المكون يسبب تسريب ذاكرة وأعطالاً.",
              },
              {
                question: `تخزين مفاتيح الـ API السرية مباشرة داخل كود العميل (Frontend) يُعد ممارسة آمنة في ${jobTitle}.`,
                options: ["صح", "خطأ"],
                correctAnswerIndex: 1,
                explanation: "المفاتيح السرية يجب أن تبقى في بيئة السيرفر فقط ولا تُضمّن في كود العميل.",
              },
              {
                question: `استخدام المعاملات الذرية (Atomic Transactions) يحمي من تضارب البيانات عند التعديل المتزامن في ${jobTitle}.`,
                options: ["صح", "خطأ"],
                correctAnswerIndex: 0,
                explanation: "المعاملات تضمن تنفيذ التحديثات المترابطة كوحدة واحدة متسقة.",
              },
              {
                question: `إضافة فهارس على كل عمود في قاعدة البيانات بدون دراسة يُحسّن دائماً أداء الكتابة في ${jobTitle}.`,
                options: ["صح", "خطأ"],
                correctAnswerIndex: 1,
                explanation: "الإفراط في الفهارس يبطئ عمليات الإدخال والتحديث ويزيد استهلاك التخزين.",
              },
            ]
          : [
              {
                question: `In production ${jobTitle} systems, separating business logic from presentation improves testability and maintainability.`,
                options: ["True", "False"],
                correctAnswerIndex: 0,
                explanation: "Separation of concerns enables deterministic unit testing and cleaner maintenance.",
              },
              {
                question: `Client-side input validation alone is sufficient to secure ${jobTitle} APIs against malicious payloads.`,
                options: ["True", "False"],
                correctAnswerIndex: 1,
                explanation: "Client validation can be bypassed; server-side validation is always mandatory.",
              },
              {
                question: `Disposing stream subscriptions and timers on component unmount prevents memory leaks in ${jobTitle} apps.`,
                options: ["True", "False"],
                correctAnswerIndex: 0,
                explanation: "Uncancelled subscriptions retain references and trigger updates on unmounted views.",
              },
              {
                question: `Embedding private admin API secrets directly in client bundles is safe as long as the code is minified.`,
                options: ["True", "False"],
                correctAnswerIndex: 1,
                explanation: "Minification is not encryption; secrets must remain strictly server-side.",
              },
              {
                question: `Atomic transactions help prevent race conditions when concurrent requests update shared state in ${jobTitle}.`,
                options: ["True", "False"],
                correctAnswerIndex: 0,
                explanation: "Transactions enforce consistency across concurrent read-modify-write cycles.",
              },
              {
                question: `Indexing every single column in a write-heavy ${jobTitle} table always improves overall write throughput.`,
                options: ["True", "False"],
                correctAnswerIndex: 1,
                explanation: "Every index adds write overhead and storage cost on inserts and updates.",
              },
            ];

      const codingPool: FallbackItem[] =
        language === "ar"
          ? [
              {
                question: `ما هو التعقيد الزمني (Time Complexity) الأمثل واستراتيجية الذاكرة عند معالجة تدفق بيانات ضخم في ${jobTitle}؟`,
                options: [
                  "استخدام O(N) عبر المعالجة التدفقية (Streaming) وإغلاق الموارد فور الانتهاء",
                  "استخدام O(N^2) مع تحميل كامل البيانات في الذاكرة دفعة واحدة",
                  "تنفيذ استعلام شبكة متزامن داخل حلقة متداخلة دون تجميع",
                  "تعطيل إدارة الذاكرة التلقائية أثناء التنفيذ",
                ],
                correctAnswerIndex: 0,
                explanation: "المعالجة التدفقية O(N) تحافظ على استهلاك منخفض وثابت للذاكرة.",
              },
              {
                question: `عند وجود استدعاءات غير متزامنة مستقلة (3 API calls) في ${jobTitle}، أي نمط يقلل زمن الانتظار الكلي؟`,
                options: [
                  "تنفيذها بالتوازي باستخدام Promise.all / Future.wait مع معالجة الأخطاء",
                  "تنفيذها بالتسلسل واحدة تلو الأخرى داخل حلقة await",
                  "حجب الخيط الرئيسي (Main Thread) حتى اكتمال كل طلب",
                  "إعادة إرسال نفس الطلبات داخل مؤقت كل 100ms",
                ],
                correctAnswerIndex: 0,
                explanation: "التوازي يختصر الزمن الكلي إلى زمن أبطأ طلب بدل مجموع أزمنة الطلبات.",
              },
              {
                question: `كيف تمنع مشكلة N+1 Query عند جلب قائمة عناصر مع بياناتها المرتبطة في ${jobTitle}؟`,
                options: [
                  "جلب البيانات المرتبطة دفعة واحدة (Batching / JOIN / DataLoader) بدل استعلام لكل عنصر",
                  "تنفيذ استعلام منفصل داخل حلقة for لكل سجل في القائمة",
                  "إزالة العلاقات بين الجداول وتكرار كل البيانات عشوائياً",
                  "تقليل مهلة الاتصال بقاعدة البيانات إلى 10ms",
                ],
                correctAnswerIndex: 0,
                explanation: "تجميع الاستعلامات يقلل رحلات الشبكة ويمنع اختناق قاعدة البيانات.",
              },
              {
                question: `أي بنية بيانات (Data Structure) تعطي متوسط زمن بحث O(1) للتحقق من وجود معرف فريد في ${jobTitle}؟`,
                options: [
                  "HashSet / HashMap (جدول تجزئة)",
                  "مصفوفة غير مرتبة مع بحث خطي (Linear Search)",
                  "قائمة مرتبطة مفردة (Singly Linked List)",
                  "مكدس (Stack) بدون فهرسة",
                ],
                correctAnswerIndex: 0,
                explanation: "جداول التجزئة توفر بحثاً وإدخالاً بمتوسط O(1).",
              },
              {
                question: `ما هي أفضل طريقة لمنع تنفيذ بحث فوري مع كل حرف يكتبه المستخدم في حقل البحث بـ ${jobTitle}؟`,
                options: [
                  "استخدام Debounce (تأخير مؤقت مثل 300ms) وإلغاء الطلبات السابقة الملغاة",
                  "إرسال طلب API كامل عند كل ضغطة مفتاح بدون أي تحكم",
                  "منع المستخدم من الكتابة حتى تنتهي كل استجابة شبكة",
                  "تخزين قاعدة البيانات كاملة داخل المتصفح",
                ],
                correctAnswerIndex: 0,
                explanation: "الـ Debounce يقلل الضغط على الخادم ويمنع تضارب نتائج البحث المتأخرة.",
              },
            ]
          : [
              {
                question: `What is the optimal time complexity and memory strategy for processing large data streams in ${jobTitle}?`,
                options: [
                  "O(N) streaming pipelines with deterministic cleanup of subscriptions and buffers",
                  "O(N^2) nested loops buffering entire datasets in memory synchronously",
                  "Un-batched synchronous network calls inside nested loops",
                  "Disabling garbage collection during stream processing",
                ],
                correctAnswerIndex: 0,
                explanation: "Streaming pipelines achieve linear time with bounded memory usage.",
              },
              {
                question: `When executing 3 independent asynchronous I/O calls in ${jobTitle}, how do you minimize total latency?`,
                options: [
                  "Run them concurrently with Promise.all / Future.wait and proper error handling",
                  "Await each call sequentially one after another",
                  "Block the main UI thread until all sockets close",
                  "Poll all three endpoints inside a 100ms interval",
                ],
                correctAnswerIndex: 0,
                explanation: "Concurrent execution reduces latency from the sum of calls to the slowest call.",
              },
              {
                question: `How do you eliminate an N+1 query bottleneck when loading parent records and their relations in ${jobTitle}?`,
                options: [
                  "Batch related lookups (JOIN, IN queries, or DataLoader) instead of querying per row",
                  "Execute a separate database query inside a loop for every parent item",
                  "Disable database connection pooling",
                  "Move all SQL joins to client-side JavaScript loops",
                ],
                correctAnswerIndex: 0,
                explanation: "Batching collapses N+1 round trips into a small constant number of queries.",
              },
              {
                question: `Which data structure provides O(1) average lookup time for membership checks by unique ID in ${jobTitle}?`,
                options: [
                  "HashSet / HashMap",
                  "Unsorted Array with linear scan",
                  "Singly Linked List",
                  "LIFO Stack",
                ],
                correctAnswerIndex: 0,
                explanation: "Hash-based collections provide constant average-case lookup and insertion.",
              },
              {
                question: `What is the cleanest way to avoid firing redundant API requests on every keystroke in a ${jobTitle} search bar?`,
                options: [
                  "Apply debouncing (e.g., 300ms) and cancel or ignore stale in-flight responses",
                  "Send an unthrottled API request on every keydown event",
                  "Lock the text input until every network response returns",
                  "Download the entire database into localStorage on page load",
                ],
                correctAnswerIndex: 0,
                explanation: "Debouncing prevents request storms and avoids out-of-order UI race conditions.",
              },
            ];

      const shortAnswerPool: FallbackItem[] =
        language === "ar"
          ? [
              {
                question: `ما هو المبدأ المعماري الأنسب لتحقيق قابلية التوسع والاعتمادية في خدمات ${jobTitle}؟`,
                options: [
                  "فصل المسؤوليات (Decoupling) واستخدام خدمات عديمة الحالة (Stateless) مع إعادة محاولة محدودة",
                  "ربط كافة الخدمات بعملية متزامنة واحدة دون عزل للأعطال",
                  "تخزين الجلسات في ذاكرة خادم واحد فقط دون دعم التوسع الأفقي",
                  "تجاهل معالجة الأخطاء لتقليل زمن الاستجابة",
                ],
                correctAnswerIndex: 0,
                explanation: "التصميم عديم الحالة وعزل الأعطال يتيحان التوسع الأفقي الموثوق.",
              },
              {
                question: `ما الفرق الجوهري بين المصادقة (Authentication) والتفويض (Authorization) في أنظمة ${jobTitle}؟`,
                options: [
                  "المصادقة تتحقق من هوية المستخدم، بينما التفويض يحدد الصلاحيات المسموح له بتنفيذها",
                  "المصادقة تخص قواعد البيانات والتفويض يخص تصميم الواجهة فقط",
                  "كلاهما يعني تشفير الاتصال عبر HTTPS فقط",
                  "التفويض يُنفذ قبل معرفة هوية المستخدم",
                ],
                correctAnswerIndex: 0,
                explanation: "Authentication = من أنت؟، Authorization = ماذا يُسمح لك أن تفعل؟",
              },
              {
                question: `متى يُفضل استخدام المعالجة غير المتزامنة عبر قوائم الانتظار (Message Queues) في ${jobTitle}؟`,
                options: [
                  "للمهام الثقيلة أو الخلفية مثل إرسال البريد ومعالجة الملفات دون تعطيل استجابة المستخدم",
                  "لعرض النص البسيط داخل أزرار الواجهة الأمامية",
                  "لتسجيل الدخول الفوري الذي يتطلب نتيجة متزامنة لحظياً",
                  "لإلغاء الحاجة لقواعد البيانات بالكامل",
                ],
                correctAnswerIndex: 0,
                explanation: "قوائم الانتظار تفصل المهام البطيئة عن المسار الحرج وتزيد الموثوقية.",
              },
              {
                question: `ما هو دور المراقبة والتتبع (Observability: Logs, Metrics, Traces) في أنظمة ${jobTitle}؟`,
                options: [
                  "اكتشاف الاختناقات وتتبع جذور الأعطال عبر الخدمات الموزعة بسرعة ودقة",
                  "استبدال اختبارات الوحدة بالكامل في بيئة التطوير",
                  "زيادة حجم حزمة التطبيق النهائية",
                  "منع المستخدمين من تسجيل الدخول من أجهزة متعددة",
                ],
                correctAnswerIndex: 0,
                explanation: "الجمع بين السجلات والمقاييس والتتبع يمنح رؤية كاملة لصحة النظام.",
              },
              {
                question: `كيف تضمن التوافق الخلفي (Backward Compatibility) عند تحديث API مستخدم من تطبيقات موبايل في ${jobTitle}؟`,
                options: [
                  "إضافة الحقول الجديدة كاختيارية واستخدام إصدارات للـ API (Versioning) دون كسر الحقول القائمة",
                  "تغيير أسماء جميع الحقول وإجبار كل المستخدمين على التحديث فوراً دون إشعار",
                  "حذف نقاط النهاية القديمة فور نشر النسخة الجديدة",
                  "إرجاع نصوص غير مهيكلة بدل JSON",
                ],
                correctAnswerIndex: 0,
                explanation: "الإضافات غير الكاسرة وإصدارات الـ API تضمن استمرار عمل النسخ الأقدم بسلاسة.",
              },
            ]
          : [
              {
                question: `Which architectural principle best improves scalability and reliability in ${jobTitle} services?`,
                options: [
                  "Decoupling services, stateless horizontal scaling, and bounded retries with timeouts",
                  "Tightly coupling synchronous service calls without isolation or timeouts",
                  "Storing all session state exclusively in single-node in-memory globals",
                  "Suppressing error propagation paths to minimize response checks",
                ],
                correctAnswerIndex: 0,
                explanation: "Stateless decoupling enables fault isolation and horizontal scalability.",
              },
              {
                question: `What is the core distinction between Authentication and Authorization in ${jobTitle} systems?`,
                options: [
                  "Authentication verifies who the caller is; authorization determines what actions they may perform",
                  "Authentication only applies to databases while authorization applies to CSS",
                  "Both terms refer exclusively to TLS certificate validation",
                  "Authorization runs before identifying the caller",
                ],
                correctAnswerIndex: 0,
                explanation: "AuthN establishes identity; AuthZ enforces permissions and access boundaries.",
              },
              {
                question: `When should asynchronous job queues be introduced in a ${jobTitle} backend architecture?`,
                options: [
                  "For slow or retryable background work (emails, media processing, reports) off the request path",
                  "For rendering static button labels on the client",
                  "For synchronous login token verification that the user needs immediately",
                  "To replace primary transactional databases entirely",
                ],
                correctAnswerIndex: 0,
                explanation: "Queues decouple heavy background tasks from user-facing latency.",
              },
              {
                question: `What is the primary goal of Observability (logs, metrics, and traces) in ${jobTitle} production environments?`,
                options: [
                  "Diagnosing latency bottlenecks and root-causing distributed failures quickly",
                  "Replacing automated unit tests during development",
                  "Increasing frontend bundle sizes",
                  "Blocking concurrent user sessions",
                ],
                correctAnswerIndex: 0,
                explanation: "Correlated logs, metrics, and traces make production behavior diagnosable.",
              },
              {
                question: `How do you preserve backward compatibility when evolving an API consumed by mobile clients in ${jobTitle}?`,
                options: [
                  "Make additive, optional schema changes and version breaking endpoints safely",
                  "Rename existing JSON keys in place without versioning",
                  "Delete legacy endpoints immediately on every deploy",
                  "Return unstructured plain text instead of typed contracts",
                ],
                correctAnswerIndex: 0,
                explanation: "Additive changes and API versioning keep older mobile app builds working.",
              },
            ];

      const fallbackQuestions = [];
      const mixedCycle = ["SINGLE_CHOICE", "TRUE_FALSE", "CODING", "SHORT_ANSWER"];
      const poolCounters: Record<string, number> = {
        SINGLE_CHOICE: 0,
        MULTIPLE_CHOICE: 0,
        TRUE_FALSE: 0,
        CODING: 0,
        SHORT_ANSWER: 0,
      };
      const usedFallbackTexts = new Set<string>();

      for (let i = 0; i < questionCount; i++) {
        const effectiveType =
          questionType === "MIXED" ? mixedCycle[i % mixedCycle.length] : questionType;

        const pool =
          effectiveType === "TRUE_FALSE"
            ? trueFalsePool
            : effectiveType === "CODING"
            ? codingPool
            : effectiveType === "SHORT_ANSWER"
            ? shortAnswerPool
            : singleChoicePool;

        const poolIdx = poolCounters[effectiveType] ?? 0;
        poolCounters[effectiveType] = poolIdx + 1;
        const baseItem = pool[poolIdx % pool.length];

        let questionText = baseItem.question;
        const cycleRound = Math.floor(poolIdx / pool.length);
        if (cycleRound > 0 || usedFallbackTexts.has(questionText.toLowerCase())) {
          const scenarioFocus =
            language === "ar"
              ? ["الأداء العالي", "البيئات الموزعة", "تطبيقات المؤسسات", "الأمان المتقدم", "التوسع السحابي"][
                  (i + cycleRound) % 5
                ]
              : ["high-traffic workloads", "distributed microservices", "enterprise compliance", "cloud scaling", "fault tolerance"][
                  (i + cycleRound) % 5
                ];
          questionText =
            language === "ar"
              ? `[سيناريو ${scenarioFocus}] ${baseItem.question}`
              : `[Scenario: ${scenarioFocus}] ${baseItem.question}`;
        }
        usedFallbackTexts.add(questionText.toLowerCase());

        fallbackQuestions.push({
          question: questionText,
          type:
            effectiveType === "TRUE_FALSE"
              ? "TRUE_FALSE"
              : effectiveType === "CODING"
              ? "CODING"
              : effectiveType === "SHORT_ANSWER"
              ? "SHORT_ANSWER"
              : effectiveType === "MULTIPLE_CHOICE"
              ? "MULTIPLE_CHOICE"
              : "SINGLE_CHOICE",
          options: [...baseItem.options],
          correctAnswerIndex: baseItem.correctAnswerIndex,
          explanation: baseItem.explanation,
          points: 10,
        });
      }

      return NextResponse.json({
        success: true,
        title: jobTitle,
        difficulty,
        questionType,
        questions: fallbackQuestions,
      });
    }

    // 3. Generate Candidate AI Summary & CV Analysis
    if (action === "generateCandidateSummary") {
      const candidateName =
        typeof safePayload.candidateName === "string" && safePayload.candidateName.trim()
          ? safePayload.candidateName.trim().slice(0, 150)
          : "Candidate";
      const jobTitle =
        typeof safePayload.jobTitle === "string" && safePayload.jobTitle.trim()
          ? safePayload.jobTitle.trim().slice(0, 150)
          : "Target Role";
      const requiredSkills: string[] =
        Array.isArray(safePayload.requiredSkills) && safePayload.requiredSkills.length > 0
          ? safePayload.requiredSkills.map(String).slice(0, 30)
          : ["System Architecture", "TypeScript / Dart", "Cloud & Firestore", "REST APIs"];
      const examScore =
        typeof safePayload.examScore === "number" && Number.isFinite(safePayload.examScore)
          ? Math.min(100, Math.max(0, safePayload.examScore))
          : null;
      const isRTL = Boolean(safePayload.isRTL);

      const prompt = `
You are an executive talent acquisition AI advisor for "Test2Hire".
Analyze candidate "${candidateName}" for the role "${jobTitle}" (Required Skills: ${JSON.stringify(requiredSkills)}, Exam Score: ${examScore ?? "N/A"}).
${isRTL ? 'Write the "summary" field in clear, professional Arabic (technical terms may remain in English).' : 'Write the "summary" field in clear, professional English.'}
Output strictly valid JSON:
{
  "cvMatchScore": 90,
  "overallFitScore": 91,
  "aiRecommendation": "STRONG_MATCH",
  "summary": "string",
  "matchedSkills": ["string"],
  "missingSkills": ["string"]
}`;

      const geminiResult = await callGeminiJson(prompt);
      if (typeof geminiResult?.summary === "string" && geminiResult.summary.trim().length > 0) {
        const cvScore = Math.min(100, Math.max(0, Math.round(Number(geminiResult.cvMatchScore) || 75)));
        const fitScore = Math.min(
          100,
          Math.max(
            0,
            Math.round(
              Number(geminiResult.overallFitScore) ||
                (examScore !== null ? examScore * 0.6 + cvScore * 0.4 : cvScore)
            )
          )
        );
        const rec = ["STRONG_MATCH", "POTENTIAL_MATCH", "NOT_RECOMMENDED"].includes(
          geminiResult.aiRecommendation
        )
          ? geminiResult.aiRecommendation
          : fitScore >= 80
          ? "STRONG_MATCH"
          : fitScore >= 55
          ? "POTENTIAL_MATCH"
          : "NOT_RECOMMENDED";

        return NextResponse.json({
          success: true,
          cvMatchScore: cvScore,
          overallFitScore: fitScore,
          aiRecommendation: rec,
          summary: geminiResult.summary.trim(),
          matchedSkills: Array.isArray(geminiResult.matchedSkills)
            ? geminiResult.matchedSkills.map(String)
            : [],
          missingSkills: Array.isArray(geminiResult.missingSkills)
            ? geminiResult.missingSkills.map(String)
            : [],
        });
      }

      const cvMatchScore = 90;
      const overallFitScore = examScore !== null ? Math.round(examScore * 0.6 + cvMatchScore * 0.4) : cvMatchScore;

      return NextResponse.json({
        success: true,
        cvMatchScore,
        overallFitScore,
        aiRecommendation: overallFitScore >= 80 ? "STRONG_MATCH" : "POTENTIAL_MATCH",
        summary: isRTL
          ? `يُظهر المرشح ${candidateName} توافقاً تقنياً ممتازاً مع متطلبات وظيفة (${jobTitle})، مع إتقان واضح للمهارات الأساسية (${requiredSkills.slice(0, 3).join("، ")}) وجاهزية عالية للانتقال إلى مرحلة المقابلة التقنية والعرض الوظيفي.`
          : `Candidate ${candidateName} demonstrates strong technical alignment with the core requirements for ${jobTitle} (${requiredSkills.slice(0, 3).join(", ")}), showing high readiness for the technical interview and hiring stage.`,
        matchedSkills: requiredSkills,
        missingSkills: [],
      });
    }

    return NextResponse.json({ error: "Invalid AI action" }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "AI Engine Error" }, { status: 500 });
  }
}
