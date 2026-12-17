async function callGeminiModel(model, prompt, apiKey) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    const error = new Error(errText);
    error.status = response.status;
    throw error;
  }

  const data = await response.json();
  return data?.candidates?.[0]?.content?.parts?.[0]?.text || 'No suggestion generated.';
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function generateAIFix(bug) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment variables.');
  }

  const prompt = `You are a senior software engineer. Analyze this bug and provide a clear, concise fix.

Bug Title: ${bug.title}
Module: ${bug.module || bug.module_tag || 'General'}
Severity: ${bug.severity || 'Medium'}
Description: ${bug.description || 'N/A'}
Steps to Reproduce: ${bug.steps_to_reproduce || 'N/A'}
Expected Result: ${bug.expected_behavior || bug.expected_result || 'N/A'}
Actual Result: ${bug.actual_behavior || bug.actual_result || 'N/A'}

Please respond in clean, structured format with:
1. **Probable Root Cause**
2. **Step-by-Step Fix**
3. **Suggested Code Patch** (if applicable)
4. **How to Verify**`;

  const models = ['gemini-3.5-flash-lite', 'gemini-3.5-flash'];
  let lastError;

  for (const model of models) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        return await callGeminiModel(model, prompt, apiKey);
      } catch (err) {
        lastError = err;
        // 503 বা 429 হলে ২ সেকেন্ড অপেক্ষা করে আবার চেষ্টা করবে
        if ((err.status === 503 || err.status === 429) && attempt < 2) {
          await delay(2000);
          continue;
        }
        break;
      }
    }
  }

  throw new Error(`Gemini API is currently busy (503). Please try again in a minute. Details: ${lastError?.message || ''}`);
}

module.exports = { generateAIFix };
