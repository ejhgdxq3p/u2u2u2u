import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Camera, MessageSquare, Sparkles, Zap, Heart, Ghost, Mic, MicOff } from 'lucide-react';
import { GoogleGenerativeAI } from '@google/generative-ai';

// --- Configuration ---
const API_KEY = "AIzaSyBk7DC3P4ct32mbhr0w-nC0zPctduf1SsA";
const MODEL_NAME = "gemini-1.5-flash";

// --- Types ---
interface Persona {
  id: string;
  name: string;
  desc: string;
  icon: React.ReactNode;
  color: string;
  bg: string;
  emoji: string;
  promptStyle: string;
}

// --- 1. Persona Configuration ---
const PERSONAS: Persona[] = [
  {
    id: 'tsundere',
    name: 'Tsundere Princess',
    desc: 'Hmph, dummy! I\'m not helping you because I like you or anything!',
    icon: <Heart className="text-pink-500" size={32} />,
    color: 'border-pink-500',
    bg: 'bg-pink-500/20',
    emoji: '( ￣っ￣)',
    promptStyle: "You are a Tsundere character. You are haughty and harsh but secretly care. Use emojis like ( ￣っ￣)."
  },
  {
    id: 'chuunibyou',
    name: 'Dark Flame Master',
    desc: 'It is not me who is wrong, it is the world! (Maniacal laugh)',
    icon: <Zap className="text-yellow-400" size={32} />,
    color: 'border-yellow-400',
    bg: 'bg-yellow-500/20',
    emoji: 'ψ(｀∇´)ψ',
    promptStyle: "You are a Chuunibyou character (delusional about magical powers). Talk about destiny, darkness, and hidden powers."
  },
  {
    id: 'shy',
    name: 'Shy Introvert',
    desc: 'U-um... sorry to bother you...',
    icon: <Ghost className="text-blue-400" size={32} />,
    color: 'border-blue-400',
    bg: 'bg-blue-500/20',
    emoji: '(*/ω＼*)',
    promptStyle: "You are extremely shy and socially anxious. Stutter often and apologize profusely."
  }
];

// --- Helper: Speech Recognition Type ---
declare global {
  interface Window {
    SpeechRecognition: any;
    webkitSpeechRecognition: any;
  }
}

export default function App() {
  // --- State ---
  const [step, setStep] = useState(0); // 0:Name, 1:Persona, 2:Game
  const [playerName, setPlayerName] = useState('');
  const [myPersona, setMyPersona] = useState<Persona | null>(null);
  
  // Game Loop State
  const [npcText, setNpcText] = useState("Connecting to brain waves...");
  const [npcEmotionAnalysis, setNpcEmotionAnalysis] = useState("");
  const [subtitles, setSubtitles] = useState(""); // User speech
  const [isListening, setIsListening] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  // Refs
  const videoRef = useRef<HTMLVideoElement>(null);
  const recognitionRef = useRef<any>(null);
  
  // --- Initialize Gemini ---
  const genAI = new GoogleGenerativeAI(API_KEY);
  const model = genAI.getGenerativeModel({ model: MODEL_NAME });

  // --- Start Camera ---
  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch (err) {
      console.error("Camera failed:", err);
    }
  };

  // --- Start Speech Recognition ---
  const toggleListening = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
    } else {
      const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SpeechRecognition) {
        alert("Browser does not support Speech API");
        return;
      }
      
      const recognition = new SpeechRecognition();
      recognition.lang = 'en-US';
      recognition.continuous = true;
      recognition.interimResults = true;

      recognition.onresult = (event: any) => {
        let interimTranscript = '';
        let finalTranscript = '';

        for (let i = event.resultIndex; i < event.results.length; ++i) {
          if (event.results[i].isFinal) {
            finalTranscript += event.results[i][0].transcript;
          } else {
            interimTranscript += event.results[i][0].transcript;
          }
        }
        // Update subtitles with the latest text
        if (finalTranscript || interimTranscript) {
             setSubtitles((prev) => {
                 // Keep only last few words if it gets too long for visual clarity
                 const full = prev + (prev && finalTranscript ? ' ' : '') + finalTranscript;
                 // For current display, show interim if available, or just the accumulated valid text
                 return full.slice(-200); // Simple buffer limit
             });
        }
      };

      recognition.onerror = (event: any) => {
        console.error("Speech recognition error", event.error);
      };

      recognition.start();
      recognitionRef.current = recognition;
      setIsListening(true);
    }
  };

  // --- Capture & Analyze ---
  const captureAndAnalyze = useCallback(async () => {
    if (!videoRef.current || !myPersona) return;
    
    setIsAnalyzing(true);

    try {
        // 1. Capture Image
        const canvas = document.createElement('canvas');
        canvas.width = videoRef.current.videoWidth;
        canvas.height = videoRef.current.videoHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        
        ctx.drawImage(videoRef.current, 0, 0);
        const base64Image = canvas.toDataURL('image/jpeg', 0.8).split(',')[1];

        // 2. Prepare Prompt
        // We use the accumulated subtitles as the "Voice content"
        const prompt = `
          You are acting as a character: ${myPersona.name}.
          Character Logic: ${myPersona.promptStyle}
          
          User's Name: ${playerName}
          User's Current Speech (Subtitles): "${subtitles}"
          
          Task:
          1. Analyze the user's emotion from the attached image (facial expression) and their speech text.
          2. Provide specific feedback on their emotion (e.g., "You look confused", "You seem happy").
          3. Format the response as a JSON object with two fields:
             - "emotion_analysis": A short string describing the analysis (English only).
             - "character_response": Your response to the user based on your persona (English only).
             
          IMPORTANT: OUTPUT ONLY VALID JSON. NO MARKDOWN.
        `;

        // 3. Call Gemini
        const result = await model.generateContent([
            prompt,
            {
                inlineData: {
                    data: base64Image,
                    mimeType: "image/jpeg"
                }
            }
        ]);

        const responseText = result.response.text();
        console.log("Gemini Raw Response:", responseText); // Debug
        
        // Clean markdown code blocks if present
        const cleanJson = responseText.replace(/```json/g, '').replace(/```/g, '').trim();

        try {
            const data = JSON.parse(cleanJson);
            setNpcEmotionAnalysis(data.emotion_analysis);
            setNpcText(data.character_response);
        } catch (e) {
            console.error("JSON Parse Error", e);
            setNpcText(responseText); // Fallback
        }

    } catch (error) {
        console.error("Analysis Error:", error);
    } finally {
        setIsAnalyzing(false);
    }
  }, [subtitles, myPersona, playerName, model]);


  // --- Effect: Auto-start components on Step 2 ---
  useEffect(() => {
    if (step === 2) {
      startCamera();
    }
  }, [step]);

  // --- Cleanup ---
  useEffect(() => {
    return () => {
        if (recognitionRef.current) recognitionRef.current.stop();
    };
  }, []);


  // --- Render ---
  return (
    <div className="w-full h-screen bg-black text-white font-sans overflow-hidden relative">
      
      {/* Step 0: Name Input */}
      {step === 0 && (
        <div className="flex flex-col items-center justify-center h-full space-y-8 animate-fade-in">
          <h1 className="text-4xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-pink-500 to-purple-500">
            u2u2u2u
          </h1>
          <p className="text-gray-400">Video Conf Strategy Plan · Start</p>
          <input
            type="text"
            placeholder="Enter your codename..."
            className="px-6 py-3 rounded-full bg-gray-900 border border-gray-700 text-center text-xl focus:outline-none focus:border-pink-500 transition-all"
            value={playerName}
            onChange={(e) => setPlayerName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && playerName && setStep(1)}
          />
          <button
            onClick={() => playerName && setStep(1)}
            disabled={!playerName}
            className="px-8 py-2 bg-pink-600 rounded-full hover:bg-pink-500 disabled:opacity-50 transition-all cursor-pointer"
          >
            START LINK
          </button>
        </div>
      )}

      {/* Step 1: Select Persona */}
      {step === 1 && (
        <div className="flex flex-col items-center justify-center h-full p-4">
          <h2 className="text-2xl mb-8">Select Your Persona</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-4xl w-full">
            {PERSONAS.map((p) => (
              <div
                key={p.id}
                onClick={() => {
                  setMyPersona(p);
                  setStep(2);
                }}
                className={`cursor-pointer p-6 rounded-xl border-2 border-gray-700 hover:${p.color} bg-gray-900/80 backdrop-blur-sm transition-all transform hover:scale-105 group`}
              >
                <div className="flex flex-col items-center text-center space-y-4">
                  <div className={`p-4 rounded-full ${p.bg} group-hover:animate-bounce`}>
                    {p.icon}
                  </div>
                  <h3 className="text-xl font-bold">{p.name}</h3>
                  <p className="text-sm text-gray-400">{p.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Step 2: Game Interface */}
      {step === 2 && myPersona && (
        <div className="relative w-full h-full">
          {/* Layer 1: Camera (Background) */}
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="absolute inset-0 w-full h-full object-cover z-0 filter contrast-110 brightness-75"
          />

          {/* Decorative Border */}
          <div className="absolute inset-0 border-[20px] border-pink-500/10 pointer-events-none z-10 box-border"></div>
          
          {/* Top Left: Status */}
          <div className="absolute top-6 left-6 z-20 flex items-center space-x-4">
            <div className={`w-12 h-12 rounded-full border-2 ${myPersona.color} flex items-center justify-center bg-black/50`}>
              {myPersona.icon}
            </div>
            <div>
              <div className="text-lg font-bold text-shadow">{playerName}</div>
              <div className="text-xs text-pink-400">Target locked...</div>
            </div>
          </div>

          {/* Top Right: Debug / Analysis Feedback */}
          <div className="absolute top-6 right-6 z-20 max-w-sm">
             <div className="bg-black/60 border border-green-500/50 p-4 rounded-lg backdrop-blur text-xs font-mono text-green-400">
                <div className="font-bold border-b border-green-500/30 mb-2 pb-1 flex justify-between">
                    <span>SYSTEM ANALYSIS</span>
                    {isAnalyzing && <span className="animate-pulse">PROCESSING...</span>}
                </div>
                <div className="mb-2">
                    <span className="text-gray-400">EMOTION:</span><br/>
                    {npcEmotionAnalysis || "Waiting for data..."}
                </div>
                <div>
                   <span className="text-gray-400">TRANSCRIPT:</span><br/>
                   <span className="text-white italic">"{subtitles.slice(-50) || "..."}"</span>
                </div>
             </div>
          </div>
          
          {/* Controls: Analyze Button & Mic */}
          <div className="absolute top-1/2 right-6 z-30 flex flex-col space-y-4 transform -translate-y-1/2">
             <button 
               onClick={toggleListening}
               className={`p-4 rounded-full border-2 transition-all ${isListening ? 'bg-red-500/20 border-red-500 text-red-500 animate-pulse' : 'bg-gray-900/50 border-gray-500 text-gray-400 hover:text-white'}`}
               title="Toggle Microphone"
             >
               {isListening ? <Mic /> : <MicOff />}
             </button>

             <button 
               onClick={captureAndAnalyze}
               disabled={isAnalyzing}
               className="p-4 rounded-full bg-pink-600/80 border-2 border-pink-400 text-white hover:bg-pink-500 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
               title="Analyze Scene"
             >
                <Sparkles className={isAnalyzing ? "animate-spin" : ""} />
             </button>
          </div>

          {/* Bottom Area */}
          <div className="absolute bottom-10 left-0 right-0 z-30 px-4 md:px-20 flex flex-col items-center space-y-4">
            
            {/* Subtitles (Player Speech) */}
            <div className="w-full max-w-2xl text-center mb-4">
               {subtitles && (
                   <span className="bg-black/50 text-white px-4 py-1 rounded text-lg backdrop-blur-sm">
                       {subtitles.slice(-100)}
                   </span>
               )}
            </div>

            {/* NPC Dialog Box */}
            <div className="w-full max-w-4xl min-h-32 bg-black/80 backdrop-blur-md border-2 border-pink-500/50 rounded-xl p-6 relative flex items-center shadow-[0_0_20px_rgba(236,72,153,0.3)]">
              {/* NPC Avatar Placeholder */}
              <div className="w-16 h-16 bg-gray-700 rounded-full flex-shrink-0 mr-6 border border-gray-500 flex items-center justify-center">
                <span className="text-2xl">😈</span>
              </div>
              
              <div className="flex-1">
                <h3 className="text-pink-400 text-sm font-bold mb-1">TARGET ({myPersona.name})</h3>
                <p className="text-white text-lg leading-relaxed">
                  {npcText}
                </p>
              </div>
            </div>
          </div>

        </div>
      )}
    </div>
  );
}
