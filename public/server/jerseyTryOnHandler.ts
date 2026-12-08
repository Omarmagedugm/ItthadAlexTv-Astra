import { GoogleGenAI } from '@google/genai';

export async function jerseyTryOnHandler(req: any, res: any) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(400).json({
        error: 'مفتاح الذكاء الاصطناعي (GEMINI_API_KEY) غير متاح حالياً في خادم التطبيق. يرجى التأكد من ضبط المفتاح في إعدادات التطبيق.',
      });
    }

    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const { userImageBase64, jerseyImageBase64, logoImageBase64, selectedBackground, mood } = body;

    if (!userImageBase64 || !jerseyImageBase64) {
      return res.status(400).json({ error: 'صورة المشجع وصورة القميص مطلوبتان لتوليد الصورة.' });
    }

    const bg = selectedBackground || mood || 'room';

    const backgroundDetail = bg === 'room' ? `
SCENE: STANDING IN A WARM, AUTHENTIC "ISKANDARI FAN ROOM" (ZAEEM EL-THAGHR):
- The background is a homey room belonging to a passionate Al Ittihad fan in Alexandria.
- Walls decorated with many green and white flags and official Alittihad Alexandria club scarves (Etthadawy).
- Include framed photos of club legends and newspaper clippings of famous victories.
- Modern high-contrast lighting with a soft green ambient glow.` :
    bg === 'studio' ? `
SCENE: STANDING IN A SLEEK MODERN BRANDED STUDIO:
- Minimalist, high-end professional photo studio with a clean aesthetic.
- A wall featuring a stylish arrangement of club articles and newspaper clippings.
- Artistic display of Al Ittihad (Etthadawy) scarves and flags as cinematic backdrops.
- Prominent Al Ittihad Alexandria club logo integrated into the backlit decor.
- Clean studio shadows and professional sports photography lighting with green neon touches.` :
    bg === 'stadium' ? `
SCENE: STANDING ON THE PITCH OF THE ALEXANDRIA STADIUM:
- The background is the iconic Alexandria Stadium (historic towers visible).
- Thousands of green and white cheering fans blurred in the background.
- Floodlights creating a dramatic evening match atmosphere.
- The person looks like a star player posing on the grass.` :
    `
SCENE: CELEBRATING A "SIDI EL-BALAD" THEMED BIRTHDAY:
- Festive atmosphere with a massive green and white Al Ittihad birthday cake.
- Green and white balloons everywhere.
- A "Happy Birthday" banner with the club logo.
- The person is holding a club scarf, looking happy in a celebration setting.`;

    const prompt = `Perform a professional, high-end CLOTHING REPLACEMENT and FULL-BODY SCENE TRANSFORMATION.

IDENTITY PRESERVATION (ABSOLUTE): You MUST perfectly preserve the person's face, features, hair, eyes, and unique identity from "Customer Image". The face must be 100% IDENTICAL to the original. NO adjustments to facial structure.

BODY POSE & FULL-BODY COMPLETION (CRITICAL): 
1. If the "Customer Image" is a portrait or half-body, generate the rest of the body to create a full-body standing pose.
2. Adapt the posture to fit the environment naturally (e.g., a fan's proud stance, or an athlete's pose).

JERSEY & LOWER OUTFIT:
1. UPPER BODY: Replace the person's current outfit with the EXACT Al Ittihad Alexandria (Etthadawy) green and white jersey kit provided in "Target Jersey to Wear".
2. LOWER BODY: Complete the outfit with matching black Adidas sports pants and white Nike sneakers.
3. FIT: Ensure realistic fabric textures, natural folds, and integrated lighting.
4. BRANDING: Use the "Official Club Logo" as the mandatory reference for the crest/badge.

${backgroundDetail}

STYLE: 8k resolution, ultra-photorealistic sports/studio photography.

OUTPUT: Return ONLY the transformed image.`;

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    const aiParts: any[] = [
      { text: 'Customer Image (Identity to preserve):' },
      { inlineData: { data: userImageBase64, mimeType: 'image/jpeg' } },
      { text: 'Target Jersey to Wear:' },
      { inlineData: { data: jerseyImageBase64, mimeType: 'image/jpeg' } },
    ];

    if (logoImageBase64) {
      aiParts.push({ text: 'Official Club Logo (Brand Reference):' });
      aiParts.push({ inlineData: { data: logoImageBase64, mimeType: 'image/jpeg' } });
    }

    aiParts.push({ text: prompt });

    const modelsToTry = [
      'gemini-2.5-flash-image',
      'gemini-3.1-flash-image',
      'gemini-3.1-flash-lite-image',
      'gemini-3-pro-image',
    ];
    let response: any = null;
    let lastError: any = null;

    for (const modelName of modelsToTry) {
      try {
        console.log(`Generating image with model: ${modelName}`);
        const configObj: any = {};
        if (modelName.includes('image') || modelName.includes('imagen')) {
          configObj.imageConfig = { aspectRatio: '3:4' };
        }

        response = await ai.models.generateContent({
          model: modelName,
          contents: { parts: aiParts },
          ...(Object.keys(configObj).length > 0 ? { config: configObj } : {}),
        });
        if (response) break;
      } catch (err: any) {
        console.warn(`Model ${modelName} failed:`, err?.message || err);
        lastError = err;
      }
    }

    if (!response) {
      throw lastError || new Error('فشل جميع النماذج في الاستجابة.');
    }

    let generatedImageBase64 = '';
    const candidates = response.candidates || [];
    if (candidates.length > 0 && candidates[0].content) {
      const parts = candidates[0].content.parts || [];
      for (const part of parts) {
        if (part.inlineData && part.inlineData.data) {
          generatedImageBase64 = part.inlineData.data;
          break;
        }
      }
    }

    if (!generatedImageBase64) {
      return res.status(500).json({
        error: 'الذكاء الاصطناعي لم يرجع صورة. يرجى تجربة صورة شخصية أكثر وضوحاً.',
      });
    }

    const fullDataUrl = `data:image/jpeg;base64,${generatedImageBase64}`;
    return res.json({
      image: fullDataUrl,
      imageBase64: generatedImageBase64,
    });
  } catch (error: any) {
    console.error('Error generating image in backend:', error);
    const errMsg = error?.message || String(error);
    const isQuota = errMsg.includes('429') || errMsg.includes('RESOURCE_EXHAUSTED') || errMsg.includes('quota');
    if (isQuota) {
      return res.status(429).json({
        error: 'يتطلب توليد الصور بالذكاء الاصطناعي حساب مفوتر (Paid Plan / Billing) في Google AI Studio لتفعيل حصة الصور. يرجى تفعيل الفوترة في إعدادات AI Studio.',
      });
    }
    return res.status(500).json({
      error: errMsg || 'حدث خطأ أثناء معالجة الصورة بالذكاء الاصطناعي',
    });
  }
}
