import { useEffect, useRef, useState } from "react";

const suggestions = [
  "When should I irrigate?",
  "How do I protect crop leaves?",
  "What fertilizer should I use?",
  "What should I check before rain?"
];

export default function Copilot({ apiUrl, fieldValues }) {
  const [question, setQuestion] = useState("");
  const [reply, setReply] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [voiceLanguage, setVoiceLanguage] = useState("hi-IN");
  const [listening, setListening] = useState(false);
  const [recognitionAvailable, setRecognitionAvailable] = useState(false);
  const [speechAvailable, setSpeechAvailable] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(false);
  const recognitionRef = useRef(null);

  useEffect(() => {
    setRecognitionAvailable(Boolean(window.SpeechRecognition || window.webkitSpeechRecognition));
    setSpeechAvailable(Boolean(window.speechSynthesis && window.SpeechSynthesisUtterance));
    return () => { recognitionRef.current?.abort(); window.speechSynthesis?.cancel(); };
  }, []);

  const speak = (text, language = voiceLanguage) => {
    if (!speechAvailable || !text) return;
    window.speechSynthesis.cancel();
    const utterance = new window.SpeechSynthesisUtterance(text);
    utterance.lang = language;
    utterance.rate = 0.92;
    window.speechSynthesis.speak(utterance);
  };

  const toggleListening = () => {
    if (listening) { recognitionRef.current?.stop(); return; }
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) { setError("Voice recognition is not available in this browser. You can still type your question."); return; }
    setError("");
    const recognition = new Recognition();
    recognition.lang = voiceLanguage;
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.onstart = () => setListening(true);
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results).map((result) => result[0]?.transcript || "").join("");
      setQuestion(transcript);
    };
    recognition.onerror = (event) => {
      setListening(false);
      if (event.error !== "aborted" && event.error !== "no-speech") setError(event.error === "not-allowed" ? "Microphone access was blocked. Allow it in your browser settings or type your question." : "Voice recognition stopped. Please try again or type your question.");
    };
    recognition.onend = () => { setListening(false); recognitionRef.current = null; };
    recognitionRef.current = recognition;
    try { recognition.start(); } catch { setListening(false); setError("Could not start voice recognition. Type your question instead."); }
  };

  const ask = async (event) => {
    event.preventDefault();
    const prompt = question.trim();
    if (!prompt || loading) return;
    recognitionRef.current?.stop();
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`${apiUrl}/api/copilot`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: prompt, field: fieldValues, language: voiceLanguage })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not get farm guidance.");
      setReply(data);
      if (speakReplies) speak(data.answer, voiceLanguage);
    } catch (requestError) {
      setError(requestError.message || "Could not reach the farming service. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return <section className="copilot" id="copilot" aria-labelledby="copilot-title">
    <div className="phase-heading">
      <p className="eyebrow">AI FARMING ASSISTANT · FR-36</p>
      <h2 id="copilot-title">Ask your farm copilot.</h2>
      <p>Ask in Hindi or English with voice or text. Review and correct a voice transcript before sending; answers are rule-based guidance.</p>
    </div>
    <div className="panel copilot-box">
      <div className="chat-intro"><span aria-hidden="true">✦</span><div><b>Farm Copilot</b><small>Ready to help with soil, water, weather, crop health, and costs.</small></div></div>
      <div className="copilot-voice-toolbar"><label htmlFor="copilot-language">Language<select id="copilot-language" value={voiceLanguage} onChange={(event) => { recognitionRef.current?.stop(); setVoiceLanguage(event.target.value); }}><option value="hi-IN">Hindi</option><option value="en-IN">English (India)</option></select></label><button type="button" onClick={toggleListening} disabled={!recognitionAvailable || loading} aria-pressed={listening}>{listening ? "Stop listening" : "Ask by voice"}</button><label className="speak-toggle"><input type="checkbox" checked={speakReplies} disabled={!speechAvailable} onChange={(event) => setSpeakReplies(event.target.checked)} />Speak replies automatically</label></div>
      {listening && <p className="copilot-listening" role="status">Listening in {voiceLanguage === "hi-IN" ? "Hindi" : "English"}… Speak now, then edit the transcript below if needed.</p>}
      {reply && <div className="copilot-reply" aria-live="polite"><span>{reply.topic}</span><p>{reply.answer}</p><small>{reply.disclaimer}</small>{speechAvailable && <div className="copilot-speech-actions"><button type="button" onClick={() => speak(reply.answer)}>Play reply</button><button type="button" onClick={() => window.speechSynthesis.cancel()}>Stop speech</button></div>}</div>}
      {error && <p className="copilot-error" role="alert">{error}</p>}
      <form onSubmit={ask}>
        <label className="sr-only" htmlFor="copilot-question">Your farming question or corrected voice transcript</label>
        <input id="copilot-question" value={question} onChange={(event) => setQuestion(event.target.value)} placeholder={voiceLanguage === "hi-IN" ? "अपना सवाल लिखें या बोलकर पूछें" : "Ask: When should I irrigate my field?"} disabled={loading} />
        <button type="submit" disabled={loading || !question.trim()}>{loading ? "Thinking…" : "Ask"}</button>
      </form>
      <small className="copilot-privacy-note">Voice recognition may use an online browser service and may not work offline. Review the transcript before sending. If voice is unsupported or blocked, type your question.</small>
      <div className="suggestions" aria-label="Suggested questions">{suggestions.map((item) => <button type="button" key={item} onClick={() => setQuestion(item)} disabled={loading}>{item}</button>)}</div>
    </div>
  </section>;
}
