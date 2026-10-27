import { useState, useRef, useEffect, useCallback } from 'react';
import { aiApi, Citation, AgentToolCall } from '@/app/api/ai.api';
import {
  Sparkles,
  X,
  Send,
  Loader2,
  BookOpen,
  ShieldCheck,
  HelpCircle,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  FileText,
  Bot,
  User,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Wrench,
  CalendarCheck,
  AlertCircle,
  Receipt,
} from 'lucide-react';

interface ChatMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  timestamp: Date;
  isGrounded?: boolean;
  confidenceScore?: number;
  citations?: Citation[];
  toolCalls?: AgentToolCall[];
  error?: boolean;
}

interface AiAssistantDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

const PRESET_QUESTIONS = [
  'Do you have hydraulic excavators available for rent?',
  'What is the late equipment return fee policy?',
  'Check status of my latest booking',
  'What are the security deposit requirements?',
  'List my outstanding invoices',
];

// Helper to clean markdown for TTS audio speech
function cleanTextForSpeech(text: string): string {
  return text
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[(.*?)\]\(.*?\)/g, '$1')
    .replace(/&bull;/g, '')
    .replace(/Reference: Verified against company rental guidance\./gi, '')
    .trim();
}

export function AiAssistantDrawer({ isOpen, onClose }: AiAssistantDrawerProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      sender: 'assistant',
      text: 'Hello! I am FleetOps AI, your heavy machinery rental and yard operations assistant. You can speak or type to check equipment availability, get rental quotes, view booking statuses, or consult yard safety policies.',
      timestamp: new Date(),
    },
  ]);
  const [inputQuery, setInputQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [expandedCitationId, setExpandedCitationId] = useState<string | null>(null);

  // Voice AI States
  const [isListening, setIsListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(true);
  const [voiceSupported, setVoiceSupported] = useState(false);

  const recognitionRef = useRef<any>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    if (isOpen) {
      scrollToBottom();
    }
  }, [messages, isOpen, interimTranscript]);

  // Handle ESC key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Initialize Speech Recognition
  useEffect(() => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (SpeechRecognition) {
      setVoiceSupported(true);
      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = 'en-IN';

      recognition.onstart = () => {
        setIsListening(true);
        setInterimTranscript('');
      };

      recognition.onresult = (event: any) => {
        let interim = '';
        let final = '';

        for (let i = event.resultIndex; i < event.results.length; ++i) {
          if (event.results[i].isFinal) {
            final += event.results[i][0].transcript;
          } else {
            interim += event.results[i][0].transcript;
          }
        }

        if (interim) {
          setInterimTranscript(interim);
        }
        if (final) {
          setInputQuery((prev) => (prev ? `${prev} ${final}` : final));
          setInterimTranscript('');
        }
      };

      recognition.onerror = (event: any) => {
        console.warn('Speech recognition error:', event.error);
        setIsListening(false);
        setInterimTranscript('');
      };

      recognition.onend = () => {
        setIsListening(false);
        setInterimTranscript('');
      };

      recognitionRef.current = recognition;
    }
  }, []);

  // TTS Speech Synthesis function
  const speakText = useCallback(
    (textToSpeak: string) => {
      if (!ttsEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) {
        return;
      }

      window.speechSynthesis.cancel();
      const cleaned = cleanTextForSpeech(textToSpeak);
      if (!cleaned) return;

      const utterance = new SpeechSynthesisUtterance(cleaned);
      utterance.rate = 1.0;
      utterance.pitch = 1.0;

      // Select voice if available
      const voices = window.speechSynthesis.getVoices();
      const indianVoice = voices.find(
        (v) => v.lang.includes('en-IN') || v.name.includes('India')
      );
      const englishVoice = indianVoice || voices.find((v) => v.lang.startsWith('en'));
      if (englishVoice) {
        utterance.voice = englishVoice;
      }

      utterance.onstart = () => setIsSpeaking(true);
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);

      window.speechSynthesis.speak(utterance);
    },
    [ttsEnabled]
  );

  const stopSpeaking = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
    }
  };

  const toggleListening = () => {
    if (!voiceSupported || !recognitionRef.current) {
      alert('Speech recognition is not supported in this browser. Please use Chrome, Edge, or Safari.');
      return;
    }

    if (isListening) {
      recognitionRef.current.stop();
      setIsListening(false);
    } else {
      stopSpeaking();
      try {
        recognitionRef.current.start();
      } catch (err) {
        console.error('Failed to start speech recognition:', err);
      }
    }
  };

  const handleSend = async (queryToSend?: string) => {
    const text = (queryToSend || inputQuery).trim();
    if (!text || isLoading) return;

    stopSpeaking();
    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
    }

    const userMsgId = `user-${Date.now()}`;
    const userMsg: ChatMessage = {
      id: userMsgId,
      sender: 'user',
      text,
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInputQuery('');
    setInterimTranscript('');
    setIsLoading(true);

    try {
      // Use operational agent endpoint to coordinate tool calling & RAG fallback
      const response = await aiApi.chat(text);
      const assistantMsg: ChatMessage = {
        id: `ai-${Date.now()}`,
        sender: 'assistant',
        text: response.reply,
        timestamp: new Date(),
        isGrounded: response.is_grounded,
        toolCalls: response.tool_calls,
      };

      setMessages((prev) => [...prev, assistantMsg]);
      speakText(response.reply);
    } catch (err: any) {
      const errorMsg: ChatMessage = {
        id: `err-${Date.now()}`,
        sender: 'assistant',
        text: `Unable to process request: ${err.message || 'The AI service is temporarily unavailable.'}`,
        timestamp: new Date(),
        error: true,
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleClearChat = () => {
    stopSpeaking();
    setMessages([
      {
        id: `welcome-${Date.now()}`,
        sender: 'assistant',
        text: 'Chat history cleared. How can I assist you with your equipment rental questions?',
        timestamp: new Date(),
      },
    ]);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-hidden">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-slate-950/60 backdrop-blur-xs transition-opacity duration-300"
        onClick={onClose}
      />

      <div className="fixed inset-y-0 right-0 max-w-full flex pl-10">
        <aside
          role="dialog"
          aria-label="FleetOps AI Assistant"
          aria-modal="true"
          className="w-screen max-w-lg bg-white shadow-2xl flex flex-col border-l border-slate-200"
        >
          {/* Header */}
          <div className="p-4 bg-slate-900 text-white flex items-center justify-between border-b border-slate-800">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center font-black shadow-md shadow-amber-500/20">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <h2 className="text-sm font-bold tracking-tight text-white">FleetOps Voice & AI Agent</h2>
                  <span className="text-[10px] font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/30 px-1.5 py-0.2 rounded-full">
                    Operational + RAG
                  </span>
                </div>
                <p className="text-[11px] text-slate-400">Autonomous Yard Dispatch & Rental Engine</p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              {/* TTS Mute Toggle */}
              <button
                onClick={() => {
                  if (isSpeaking) stopSpeaking();
                  setTtsEnabled(!ttsEnabled);
                }}
                className={`p-1.5 rounded-lg transition-colors ${
                  ttsEnabled
                    ? 'text-amber-400 hover:text-amber-300 hover:bg-slate-800'
                    : 'text-slate-500 hover:text-slate-300 hover:bg-slate-800'
                }`}
                title={ttsEnabled ? 'Mute AI Voice Speech' : 'Enable AI Voice Speech'}
              >
                {ttsEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>

              <button
                onClick={handleClearChat}
                className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
                title="Clear conversation"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                onClick={() => {
                  stopSpeaking();
                  onClose();
                }}
                className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
                title="Close drawer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Audio Speaking Wave Banner */}
          {isSpeaking && (
            <div className="bg-amber-500/10 border-b border-amber-500/20 px-4 py-2 flex items-center justify-between text-xs text-amber-700">
              <div className="flex items-center gap-2">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500"></span>
                </span>
                <span className="font-semibold text-[11px]">FleetOps Voice Speaking...</span>
              </div>
              <button
                onClick={stopSpeaking}
                className="text-[10px] font-bold text-amber-800 hover:underline px-2 py-0.5 rounded bg-amber-100"
              >
                Stop
              </button>
            </div>
          )}

          {/* Messages Stream */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50/70">
            {messages.map((msg) => {
              const isUser = msg.sender === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex gap-3 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}
                >
                  {/* Avatar */}
                  <div
                    className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-xs font-bold ${
                      isUser
                        ? 'bg-amber-500 text-slate-950 shadow-xs'
                        : msg.error
                        ? 'bg-rose-100 text-rose-700'
                        : 'bg-slate-900 text-amber-400'
                    }`}
                  >
                    {isUser ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
                  </div>

                  {/* Bubble */}
                  <div
                    className={`max-w-[88%] rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                      isUser
                        ? 'bg-amber-500 text-slate-950 font-medium rounded-tr-xs shadow-xs'
                        : msg.error
                        ? 'bg-rose-50 border border-rose-200 text-rose-900 rounded-tl-xs'
                        : 'bg-white border border-slate-200 text-slate-800 shadow-xs rounded-tl-xs'
                    }`}
                  >
                    <p className="whitespace-pre-line">{msg.text}</p>

                    {/* Operational Tool Call Visual Components */}
                    {!isUser && msg.toolCalls && msg.toolCalls.length > 0 && (
                      <div className="mt-3 pt-2.5 border-t border-slate-100 space-y-2.5">
                        {msg.toolCalls.map((tc, tcIdx) => {
                          // 1. Search Equipment Results Card
                          if (tc.tool_name === 'search_equipment' && tc.result?.equipment) {
                            return (
                              <div
                                key={tcIdx}
                                className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-2"
                              >
                                <div className="flex items-center justify-between text-[11px] font-bold text-slate-700">
                                  <span className="flex items-center gap-1.5">
                                    <Wrench className="w-3.5 h-3.5 text-amber-600" />
                                    Matching Yard Machinery ({tc.result.equipment.length})
                                  </span>
                                  <span className="text-[10px] text-slate-500 font-normal">
                                    Live Yard Catalog
                                  </span>
                                </div>
                                <div className="space-y-1.5">
                                  {tc.result.equipment.map((eq: any, eqIdx: number) => (
                                    <div
                                      key={eqIdx}
                                      className="p-2 bg-white rounded-lg border border-slate-200 flex items-center justify-between"
                                    >
                                      <div>
                                        <p className="font-semibold text-slate-900 text-[11px]">
                                          {eq.name}
                                        </p>
                                        <p className="text-[10px] text-slate-500">
                                          {eq.make} {eq.model} &bull; Tariff: ₹{eq.daily_rate_inr.toLocaleString('en-IN')}/day
                                        </p>
                                      </div>
                                      <button
                                        onClick={() =>
                                          handleSend(
                                            `Estimate rental price for ${eq.name} from 2026-11-01 to 2026-11-05`
                                          )
                                        }
                                        className="px-2 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 font-semibold text-[10px] rounded border border-amber-200 transition-colors"
                                      >
                                        Get Quote
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            );
                          }

                          // 2. Booking Status Card
                          if (tc.tool_name === 'get_booking_status' && tc.result?.found) {
                            return (
                              <div
                                key={tcIdx}
                                className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-3 text-[11px]"
                              >
                                <div className="flex items-center justify-between">
                                  <span className="font-bold text-emerald-900 flex items-center gap-1.5">
                                    <CalendarCheck className="w-4 h-4 text-emerald-600" />
                                    {tc.result.booking_number}
                                  </span>
                                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                                    {tc.result.status}
                                  </span>
                                </div>
                                <p className="text-emerald-800 mt-1 font-medium">
                                  {tc.result.equipment_name} ({tc.result.asset_tag})
                                </p>
                              </div>
                            );
                          }

                          // 3. Customer Invoices Card
                          if (tc.tool_name === 'get_customer_invoices' && tc.result?.invoices?.length > 0) {
                            return (
                              <div
                                key={tcIdx}
                                className="bg-indigo-50/60 border border-indigo-200 rounded-xl p-2.5 text-[11px] space-y-1.5"
                              >
                                <div className="flex items-center gap-1.5 font-bold text-indigo-900">
                                  <Receipt className="w-3.5 h-3.5 text-indigo-600" />
                                  Outstanding Billing Records ({tc.result.invoices.length})
                                </div>
                                <div className="space-y-1">
                                  {tc.result.invoices.map((inv: any, iIdx: number) => (
                                    <div
                                      key={iIdx}
                                      className="p-1.5 bg-white rounded border border-indigo-100 flex items-center justify-between text-[10px]"
                                    >
                                      <div>
                                        <span className="font-semibold text-slate-800">
                                          {inv.invoice_number}
                                        </span>
                                        <span className="text-slate-500 ml-1.5">
                                          [Booking {inv.booking_number}]
                                        </span>
                                      </div>
                                      <span className="font-bold text-indigo-700">
                                        ₹{inv.total_inr.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            );
                          }

                          // 4. Booking Confirmation Guard Card
                          if (tc.tool_name === 'create_booking_request' && tc.result?.status === 'CONFIRMATION_REQUIRED') {
                            const summary = tc.result.summary;
                            return (
                              <div
                                key={tcIdx}
                                className="bg-amber-50 border-2 border-amber-300 rounded-xl p-3 space-y-2 text-[11px]"
                              >
                                <div className="flex items-center gap-1.5 font-bold text-amber-950">
                                  <AlertCircle className="w-4 h-4 text-amber-600" />
                                  Booking Confirmation Required
                                </div>
                                <div className="bg-white p-2.5 rounded-lg border border-amber-200 space-y-1 text-[11px] text-slate-700">
                                  <div className="flex justify-between font-semibold">
                                    <span>Equipment:</span>
                                    <span className="text-slate-900">{summary.equipment_name}</span>
                                  </div>
                                  <div className="flex justify-between">
                                    <span>Rental Duration:</span>
                                    <span>{summary.rental_days} days</span>
                                  </div>
                                  <div className="flex justify-between">
                                    <span>Total Tariff (incl. 18% GST):</span>
                                    <span className="font-bold text-slate-900">
                                      ₹{summary.total_amount_inr.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                    </span>
                                  </div>
                                  <div className="flex justify-between">
                                    <span>Refundable Deposit:</span>
                                    <span>₹{summary.deposit_inr.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                                  </div>
                                </div>
                                <div className="flex gap-2 pt-1">
                                  <button
                                    onClick={() =>
                                      handleSend(
                                        `CONFIRM_BOOKING: equipment_id=${summary.equipment_id} start=${summary.start_date} end=${summary.end_date} token=${summary.confirmation_token}`
                                      )
                                    }
                                    className="flex-1 py-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold rounded-lg text-center transition-all shadow-xs"
                                  >
                                    Confirm & Submit Booking
                                  </button>
                                </div>
                              </div>
                            );
                          }

                          return null;
                        })}
                      </div>
                    )}

                    {/* Groundedness & Confidence Tag */}
                    {!isUser && msg.isGrounded !== undefined && (
                      <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-[10px]">
                        <span
                          className={`flex items-center gap-1 font-semibold ${
                            msg.isGrounded ? 'text-emerald-700' : 'text-slate-500'
                          }`}
                        >
                          {msg.isGrounded ? (
                            <>
                              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                              Policy & Engine Grounded
                            </>
                          ) : (
                            <>
                              <HelpCircle className="w-3.5 h-3.5 text-slate-400" />
                              General Guidance
                            </>
                          )}
                        </span>
                        {/* Play audio button */}
                        <button
                          onClick={() => speakText(msg.text)}
                          className="text-slate-400 hover:text-amber-600 transition-colors p-1"
                          title="Read message aloud"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    {/* Citations List */}
                    {!isUser && msg.citations && msg.citations.length > 0 && (
                      <div className="mt-3 pt-2.5 border-t border-slate-100 space-y-2">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1">
                          <BookOpen className="w-3 h-3 text-amber-500" />
                          Source Citations ({msg.citations.length})
                        </p>
                        <div className="space-y-1.5">
                          {msg.citations.map((c, idx) => {
                            const isExpanded = expandedCitationId === `${msg.id}-${idx}`;
                            return (
                              <div
                                key={idx}
                                className="bg-slate-50 border border-slate-200 rounded-lg p-2 text-[11px]"
                              >
                                <div
                                  className="flex items-center justify-between cursor-pointer font-medium text-slate-800 hover:text-amber-700"
                                  onClick={() =>
                                    setExpandedCitationId(isExpanded ? null : `${msg.id}-${idx}`)
                                  }
                                >
                                  <span className="truncate flex-1 flex items-center gap-1.5">
                                    <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                    {c.document_title}
                                  </span>
                                  {isExpanded ? (
                                    <ChevronUp className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                  ) : (
                                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                  )}
                                </div>
                                {c.section_title && (
                                  <p className="text-[10px] text-slate-600 mt-0.5">
                                    Section: {c.section_title}
                                  </p>
                                )}
                                {isExpanded && (
                                  <div className="mt-2 pt-2 border-t border-slate-200/80 text-slate-600 text-[10px] italic bg-white p-2 rounded">
                                    "{c.snippet}"
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {/* Interim Voice Transcription Bubble */}
            {isListening && interimTranscript && (
              <div className="flex gap-3 flex-row-reverse">
                <div className="w-8 h-8 rounded-full bg-amber-500/80 text-slate-950 flex items-center justify-center shrink-0">
                  <Mic className="w-4 h-4 animate-pulse text-slate-950" />
                </div>
                <div className="max-w-[85%] rounded-2xl rounded-tr-xs px-4 py-2.5 bg-amber-100 border border-amber-300 text-slate-900 text-xs italic shadow-xs">
                  {interimTranscript}...
                </div>
              </div>
            )}

            {isLoading && (
              <div className="flex gap-3">
                <div className="w-8 h-8 rounded-full bg-slate-900 text-amber-400 flex items-center justify-center shrink-0">
                  <Bot className="w-4 h-4" />
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl rounded-tl-xs px-4 py-3 shadow-xs flex items-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin text-amber-500" />
                  <span>Synthesizing operational guidance & checking live catalog...</span>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Listening Pulsing Mic Banner */}
          {isListening && (
            <div className="p-3 bg-amber-50 border-t border-amber-200 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs text-amber-900 font-semibold">
                <span className="relative flex h-3 w-3">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-3 w-3 bg-red-500"></span>
                </span>
                <span>Listening... Speak your command or question</span>
              </div>
              <button
                onClick={toggleListening}
                className="text-[11px] font-bold text-red-700 bg-red-100 hover:bg-red-200 px-2.5 py-1 rounded-md transition-colors"
              >
                Cancel
              </button>
            </div>
          )}

          {/* Preset Questions Chips */}
          <div className="p-3 bg-white border-t border-slate-100 overflow-x-auto">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-600 mb-2">
              Suggested Prompts
            </p>
            <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
              {PRESET_QUESTIONS.map((q, idx) => (
                <button
                  key={idx}
                  onClick={() => handleSend(q)}
                  disabled={isLoading}
                  className="whitespace-nowrap px-2.5 py-1 rounded-full bg-slate-100 hover:bg-amber-50 hover:text-amber-900 hover:border-amber-200 border border-slate-200 text-[10px] text-slate-600 transition-colors disabled:opacity-50"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          {/* Input Footer with Microphone Button */}
          <div className="p-3.5 bg-white border-t border-slate-200">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
              className="flex items-center gap-2"
            >
              {/* Mic Speech-to-Text Button */}
              <button
                type="button"
                onClick={toggleListening}
                disabled={isLoading}
                className={`p-2.5 rounded-xl border transition-all ${
                  isListening
                    ? 'bg-red-500 text-white border-red-600 ring-2 ring-red-400 ring-offset-1 animate-pulse'
                    : 'bg-slate-100 hover:bg-amber-100 hover:text-amber-900 text-slate-700 border-slate-300'
                }`}
                title={isListening ? 'Stop listening' : 'Start voice input (Speech to Text)'}
              >
                {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>

              <input
                type="text"
                value={inputQuery}
                onChange={(e) => setInputQuery(e.target.value)}
                placeholder="Ask about machinery, dates, booking status, or speak..."
                disabled={isLoading}
                className="flex-1 bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-amber-500 focus:bg-white transition-all disabled:opacity-50"
              />

              <button
                type="submit"
                disabled={!inputQuery.trim() || isLoading}
                className="p-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 active:bg-amber-700 text-slate-950 font-bold disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-xs"
                title="Send query"
              >
                {isLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
              </button>
            </form>
            <p className="text-[10px] text-slate-500 text-center mt-2">
              Voice assistant transcribes in real-time and speaks authoritative yard responses.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
