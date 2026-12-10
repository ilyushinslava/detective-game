import React from "react";
import {createRoot} from "react-dom/client";
import "../src/index.css";
import {DuelScreen} from "../src/components/duel/DuelScreen";
import {Modal} from "../src/components/ui/Modal";
import {AuthModal} from "../src/components/auth/AuthModal";
import {GameOverModal} from "../src/components/GameOverModal";
import {I18nProvider} from "../src/i18n/context";
import {RecoveryKeyView} from "../src/components/auth/RecoveryKeyView";
import {DUEL_CHARACTERS} from "../src/constants/duelCharacters";
const view = new URLSearchParams(location.search).get("view");
const noop = () => undefined;
createRoot(document.querySelector("#root")!).render(<I18nProvider>{
  view === "duel" ? <DuelScreen onBackToMenu={noop}/> :
  view === "auth" ? <AuthModal isOpen onClose={noop}/> :
  view === "key" ? <Modal isOpen onClose={noop}><RecoveryKeyView recoveryKey="NOIR-AAAA-BBBB-CCCC" onComplete={noop}/></Modal> :
  <GameOverModal mode="MANIAC_VS_OPERATIVE" killer={{...DUEL_CHARACTERS[0],name:"Константин Александровский"}} detective={{...DUEL_CHARACTERS[1],name:"Александра Воскресенская"}} winner="DETECTIVE" playerRole="DETECTIVE" elapsedTime="12:34" isMultiplayer onRematchRandom={noop} onRematchSame={noop} onRematchSwap={noop} onExitToMenu={noop}/>
}</I18nProvider>);

