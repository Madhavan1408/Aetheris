import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useCopilotStore } from '../../store/copilotStore';
import { usePatientStore } from '../../store/patientStore';
import { Brain, X, Send, Copy, Sparkles, AlertTriangle } from 'lucide-react';

const SUGGESTED_QUESTIONS = [
  "Why is this patient flagged?",
  "What are the immediate actions?",
  "Is this pattern consistent with sepsis?",
  "Summarize last 2 hours of vitals",
  "What medications should I check?"
];

const CopilotPanel = () => {
  const { 
    isOpen, 
    activePatientId, 
    messages, 
    isStreaming, 
    error, 
    closePanel, 
    sendMessage 
  } = useCopilotStore();

  const patients = usePatientStore((state) => state.patients);
  const activePatient = activePatientId ? patients[activePatientId] : null;

  const [inputText, setInputText] = useState('');
  const chatEndRef = useRef(null);

  // Auto-scroll to bottom of chat
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isStreaming]);

  const handleSend = () => {
    if (!inputText.trim() || isStreaming) return;
    sendMessage(inputText.trim());
    setInputText('');
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && e.ctrlKey) {
      handleSend();
    }
  };

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text);
  };

  // Helper to parse severity indicators (🔴/🟡/🟢)
  const parseSeverityBadge = (content) => {
    if (content.startsWith('🔴')) return { label: 'URGENT', style: 'bg-red-950/40 text-accentRed border border-red-500/20' };
    if (content.startsWith('🟡')) return { label: 'MONITOR', style: 'bg-amber-950/40 text-accentAmber border border-amber-500/20' };
    if (content.startsWith('🟢')) return { label: 'STABLE', style: 'bg-emerald-950/40 text-accentGreen border border-emerald-500/20' };
    return null;
  };

  // Helper to parse confidence tags [HIGH CONFIDENCE]
  const parseConfidenceLevel = (content) => {
    if (content.includes('HIGH CONFIDENCE')) return 'HIGH CONFIDENCE';
    if (content.includes('MODERATE CONFIDENCE')) return 'MODERATE CONFIDENCE';
    if (content.includes('VERIFY WITH ATTENDING') || content.includes('LOW')) return 'LOW - VERIFY WITH ATTENDING';
    return 'MODERATE CONFIDENCE';
  };

  // Cleans tag strings from content
  const cleanMessageContent = (content) => {
    let clean = content
      .replace(/🔴|🟡|🟢/g, '')
      .replace(/URGENT:|MONITOR:|STABLE:/g, '')
      .replace(/\[HIGH CONFIDENCE\]|\[MODERATE CONFIDENCE\]|\[LOW — VERIFY WITH ATTENDING\]|\[LOW - VERIFY WITH ATTENDING\]/g, '')
      .trim();
    return clean;
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.4 }}
            exit={{ opacity: 0 }}
            onClick={closePanel}
            className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs"
          />

          {/* Chat Panel */}
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 22, stiffness: 190 }}
            className="fixed bottom-0 right-0 top-0 z-50 flex h-full w-[400px] flex-col border-l border-darkBorder bg-darkCard shadow-2xl"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-darkBorder px-4 py-3 bg-[#16202C]">
              <div className="flex items-center gap-2">
                <Brain className="h-5 w-5 text-accentCyan animate-pulse" />
                <div>
                  <h2 className="font-sans text-sm font-bold text-white tracking-wide leading-none">
                    CareSync Copilot
                  </h2>
                  <span className="text-[9px] font-mono text-gray-500 uppercase">Powered by Groq llama-3.1</span>
                </div>
              </div>
              <button 
                onClick={closePanel}
                className="rounded p-1.5 text-gray-400 hover:bg-gray-800 hover:text-white"
              >
                <X className="h-4.5 w-4.5" />
              </button>
            </div>

            {/* Context Widget */}
            {activePatient && (
              <div className="border-b border-darkBorder bg-darkBg/60 p-3 flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-gray-400">Analyzing: <span className="font-sans font-bold text-white">{activePatient.name}</span></span>
                  <span className={`font-bold ${activePatient.risk_score >= 60 ? 'text-accentRed' : 'text-accentCyan'}`}>
                    Risk: {Math.round(activePatient.risk_score)}/100
                  </span>
                </div>
                {activePatient.vitals && (
                  <div className="grid grid-cols-4 gap-1 text-[10px] font-mono text-gray-400">
                    <span>SpO₂: {activePatient.vitals.spo2}%</span>
                    <span>HR: {activePatient.vitals.heart_rate}</span>
                    <span>BP: {activePatient.vitals.bp_systolic}</span>
                    <span>Temp: {activePatient.vitals.temperature}°C</span>
                  </div>
                )}
              </div>
            )}

            {/* Chat Thread */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {messages.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full text-center p-6 space-y-4">
                  <Sparkles className="h-8 w-8 text-cyan-600/40 animate-pulse" />
                  <p className="text-xs text-gray-400 font-mono">
                    Welcome to CareSync Copilot. Ask specific questions regarding active patient vitals, risk progressions, or sepsis flag criteria.
                  </p>
                  
                  {/* Suggested questions list */}
                  <div className="w-full flex flex-col gap-2 pt-2">
                    {SUGGESTED_QUESTIONS.map((q, idx) => (
                      <button
                        key={idx}
                        onClick={() => {
                          let formattedQ = q;
                          if (activePatient) {
                            formattedQ = q.replace("this patient", activePatient.name);
                          }
                          setInputText(formattedQ);
                        }}
                        className="rounded border border-darkBorder bg-darkBg/40 px-3 py-2 text-left text-xs font-sans text-gray-400 hover:border-accentCyan/30 hover:text-accentCyan transition-colors"
                      >
                        {activePatient ? q.replace("this patient", activePatient.name) : q}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((msg, i) => {
                  const isUser = msg.role === 'user';
                  const severity = !isUser ? parseSeverityBadge(msg.content) : null;
                  const confidence = !isUser ? parseConfidenceLevel(msg.content) : null;
                  const cleanedText = !isUser ? cleanMessageContent(msg.content) : msg.content;

                  return (
                    <div key={i} className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
                      <div className={`max-w-[90%] rounded-lg p-3 space-y-2 border text-xs ${
                        isUser 
                          ? 'bg-cyan-950/20 border-cyan-500/25 text-accentCyan' 
                          : 'bg-darkBg border-darkBorder text-gray-300'
                      }`}>
                        
                        {/* Severity Indicator Banner */}
                        {severity && (
                          <div className={`inline-block rounded px-1.5 py-0.5 text-[9px] font-bold ${severity.style}`}>
                            {severity.label}
                          </div>
                        )}

                        <p className={`leading-relaxed font-mono whitespace-pre-wrap`}>
                          {cleanedText}
                        </p>

                        {!isUser && (
                          <div className="flex items-center justify-between border-t border-darkBorder pt-2 text-[9px] font-mono text-gray-500">
                            <span>{confidence}</span>
                            <button
                              onClick={() => copyToClipboard(cleanedText)}
                              className="flex items-center gap-1 hover:text-white"
                              title="Copy to clipboard"
                            >
                              <Copy className="h-3 w-3" />
                              <span>Copy</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
              
              {/* Streaming state overlay */}
              {isStreaming && (
                <div className="flex justify-start">
                  <div className="rounded-lg border border-darkBorder bg-darkBg p-3 text-xs text-gray-400 font-mono flex items-center gap-2">
                    <Sparkles className="h-3.5 w-3.5 text-accentCyan animate-spin" />
                    <span>CareSync is analyzing...</span>
                  </div>
                </div>
              )}

              {error && (
                <div className="rounded border border-red-500/20 bg-red-950/25 p-3 text-xs text-accentRed flex items-center gap-2 font-mono">
                  <AlertTriangle className="h-4 w-4 animate-bounce" />
                  <span>{error}</span>
                </div>
              )}

              <div ref={chatEndRef} />
            </div>

            {/* Input Form Footer */}
            <div className="border-t border-darkBorder p-3 bg-[#16202C]">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Ask a question (Ctrl+Enter to send)..."
                  className="flex-1 rounded border border-darkBorder bg-darkBg px-3 py-2 text-xs text-white placeholder-gray-500 focus:border-accentCyan focus:outline-none font-mono"
                  disabled={isStreaming}
                />
                <button
                  onClick={handleSend}
                  disabled={!inputText.trim() || isStreaming}
                  className="rounded bg-accentCyan px-3 text-darkBg transition-colors hover:bg-cyan-400 disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                </button>
              </div>
            </div>

          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
};

export default CopilotPanel;
