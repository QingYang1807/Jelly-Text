import React from 'react';
import { JellyText } from './components/JellyText';

const App: React.FC = () => {
  return (
    <div className="relative w-full h-screen bg-slate-900 flex items-center justify-center overflow-hidden">
      <div className="absolute top-4 left-4 z-10 pointer-events-none">
        <h1 className="text-slate-500 text-sm font-mono tracking-widest uppercase">
          Physics Experiment
        </h1>
        <p className="text-slate-400 text-xs mt-1">
          Move your cursor over the text
        </p>
      </div>
      
      <JellyText text="IMPACT" />

      <div className="absolute bottom-4 right-4 z-10 pointer-events-none text-right">
         <p className="text-slate-600 text-[10px] font-mono">
          Verlet Integration • Spline Interpolation
        </p>
      </div>
    </div>
  );
};

export default App;