// Long-distance "Owl Post" chat controller for AVADRA multiplayer.
// Routes short-range messages (< owlChatDistance) instantly and dispatches
// the 3D ASCII Owl carrying a wax-sealed scroll when sender & recipient are far apart.
import { OwlCompanion } from '../entities/owl.js';
import { isDevFeatureOn } from '../core/devState.js';
import { CONFIG } from '../core/config.js';

export class OwlChat {
  constructor(mp) {
    this.mp = mp;
    this.game = mp.game;
    this.threshold = CONFIG.multiplayer?.owlChatDistance ?? 28;
    this.messages = []; // recent chat history
    this.incomingLetters = []; // arrived Owl Post parchment popups
    this.replyTargetId = null;
    this.couriers = new Map(); // msgId -> OwlCompanion for remote-sent owls
  }

  reset() {
    for (const owl of this.couriers.values()) {
      this.game.scene?.remove?.(owl.group);
      owl.reset?.();
    }
    this.couriers.clear();
    this.messages = [];
    this.incomingLetters = [];
    this.replyTargetId = null;
  }

  setThreshold(dist) {
    if (Number.isFinite(dist) && dist > 2) this.threshold = dist;
  }

  sendMessage(rawText, toId = null) {
    const text = String(rawText ?? '').trim().slice(0, 180);
    if (!text) return false;
    return this.mp.client.send({
      type: 'chat_msg',
      text,
      toId: toId || null,
    });
  }

  handleProximityChat(msg) {
    const entry = {
      id: `p-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind: 'proximity',
      fromId: msg.fromId,
      fromName: msg.fromName ?? 'Wanderer',
      toId: msg.toId ?? null,
      toName: msg.toName ?? null,
      text: String(msg.text ?? ''),
      ts: msg.ts ?? Date.now(),
    };
    this._pushMessage(entry);
    // Show a short floating speech line above the speaker.
    if (msg.fromId !== this.mp.youId) {
      this.mp.remotes.showSpeech(msg.fromId, entry.text, 4.2);
    } else {
      this.game.hud?.lobbyUi?.setLocalSpeech?.(entry.text, 4.2);
    }
    this.game.hud?.log?.(`${entry.fromName}: ${entry.text}`, 'lore');
    this.game.events?.emit?.('mp:chat', entry);
    this.game.hud?.lobbyUi?.renderChat?.();
  }

  handleOwlDispatch(msg) {
    if (!isDevFeatureOn('enableOwl')) {
      this.handleProximityChat(msg);
      return;
    }
    const fromId = msg.fromId;
    const toId = msg.toId;
    const msgId = msg.msgId;
    const dist = Math.round(Number(msg.dist) || 0);
    const isSender = fromId === this.mp.youId;
    const isRecipient = toId === this.mp.youId;

    this.game.hud?.log?.(
      isSender
        ? `Owl Post dispatched to ${msg.toName ?? 'Wanderer'} (${dist} m).`
        : isRecipient
          ? `An owl flies from ${msg.fromName ?? 'Wanderer'} (${dist} m)...`
          : `${msg.fromName ?? 'Wanderer'} sent an owl to ${msg.toName ?? 'Wanderer'}.`,
      'system',
    );

    const getSenderPos = () => {
      if (isSender) return this.game.player?.position ?? { x: 0, y: 0, z: 0 };
      const rp = this.mp.remotes.get(fromId);
      return rp ? { x: rp.x, y: rp.y, z: rp.z } : { x: 0, y: 0, z: 0 };
    };
    const getTargetPos = () => {
      if (isRecipient) return this.game.player?.position ?? { x: 0, y: 0, z: 0 };
      const rp = this.mp.remotes.get(toId);
      return rp ? { x: rp.x, y: rp.y, z: rp.z } : getSenderPos();
    };

    const onArrive = () => {
      if (isSender || isRecipient) {
        this.mp.client.send({ type: 'owl_delivered', msgId });
      }
    };

    // Sender uses their own live 3D Owl companion carrying the wax-sealed scroll.
    if (isSender && this.game.owl?.enabled) {
      this._pushMessage({
        id: `owl-out-${msgId}`,
        kind: 'owl-out',
        fromId,
        fromName: msg.fromName ?? 'You',
        toId,
        toName: msg.toName ?? 'Wanderer',
        dist,
        text: String(msg.text ?? ''),
        ts: msg.ts ?? Date.now(),
      });
      this.game.hud?.lobbyUi?.renderChat?.();
      this.game.owl.startDelivery({
        targetFn: getTargetPos,
        returnFn: getSenderPos,
        message: msg.text,
        onArrive,
        speed: Math.max(18, Math.min(36, dist * 0.65)),
      });
      return;
    }

    // Remote sender: spawn a courier Owl starting above the sender so everyone sees the flight.
    if (this.game.scene) {
      const sp = getSenderPos();
      const owl = new OwlCompanion(this.game);
      if (owl.enabled) {
        this.game.scene.add(owl.group);
        owl.position.set(sp.x + 1.2, 3.2, sp.z - 0.8);
        owl._prev.copy(owl.position);
        this.couriers.set(msgId, owl);
        owl.startDelivery({
          targetFn: getTargetPos,
          returnFn: getSenderPos,
          message: msg.text,
          onArrive,
          onReturned: () => {
            this.game.scene?.remove?.(owl.group);
            this.couriers.delete(msgId);
          },
          speed: Math.max(18, Math.min(36, dist * 0.65)),
        });
        return;
      }
    }

    // Headless / fallback timer if no scene.
    setTimeout(onArrive, 1200);
  }

  handleOwlDelivered(msg) {
    const isRecipient = msg.toId === this.mp.youId;
    const dist = Math.round(Number(msg.dist) || 0);
    const entry = {
      id: `owl-${msg.msgId}`,
      kind: 'owl',
      fromId: msg.fromId,
      fromName: msg.fromName ?? 'Wanderer',
      toId: msg.toId,
      toName: msg.toName ?? 'Wanderer',
      dist,
      text: String(msg.text ?? ''),
      ts: msg.ts ?? Date.now(),
    };
    if (isRecipient) {
      this._pushMessage(entry);
      this.incomingLetters.push(entry);
      if (this.incomingLetters.length > 5) this.incomingLetters.shift();
      this.game.events?.emit?.('mp:owl', entry);
      this.game.hud?.lobbyUi?.showOwlLetter?.(entry);
      this.game.hud?.lobbyUi?.renderChat?.();
    } else if (msg.fromId === this.mp.youId) {
      this.game.hud?.log?.(`Owl Post reached ${entry.toName}.`, 'system');
    }
  }

  dismissLetter(id) {
    this.incomingLetters = this.incomingLetters.filter((l) => l.id !== id);
  }

  update(dt) {
    if (this.couriers.size === 0) return;
    for (const owl of this.couriers.values()) {
      owl.update(dt);
    }
  }

  _pushMessage(entry) {
    this.messages.push(entry);
    if (this.messages.length > 36) this.messages.shift();
  }
}
