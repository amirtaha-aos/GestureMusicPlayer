/**
 * Gesture Detection Service
 * Uses hand landmark positions to detect gestures
 */

export type GestureType =
  | 'closed_fist'    // Play
  | 'open_palm'      // Pause
  | 'victory'        // Next track
  | 'pointing_up'    // Previous track
  | 'thumbs_up'      // Volume up
  | 'thumbs_down'    // Volume down
  | 'rock'           // Resume/Toggle
  | 'none';

export interface HandLandmark {
  x: number;
  y: number;
  z?: number;
}

export interface GestureResult {
  gesture: GestureType;
  confidence: number;
  landmarks?: HandLandmark[];
}

// Landmark indices
const WRIST = 0;
const THUMB_CMC = 1;
const THUMB_MCP = 2;
const THUMB_IP = 3;
const THUMB_TIP = 4;
const INDEX_MCP = 5;
const INDEX_PIP = 6;
const INDEX_DIP = 7;
const INDEX_TIP = 8;
const MIDDLE_MCP = 9;
const MIDDLE_PIP = 10;
const MIDDLE_DIP = 11;
const MIDDLE_TIP = 12;
const RING_MCP = 13;
const RING_PIP = 14;
const RING_DIP = 15;
const RING_TIP = 16;
const PINKY_MCP = 17;
const PINKY_PIP = 18;
const PINKY_DIP = 19;
const PINKY_TIP = 20;

class GestureService {
  private gestureHistory: GestureType[] = [];
  private readonly HISTORY_SIZE = 3;
  private lastGestureTime = 0;
  private readonly COOLDOWN_MS = 800;

  /**
   * Check if a finger is extended based on landmarks
   */
  private isFingerExtended(
    landmarks: HandLandmark[],
    tipIdx: number,
    pipIdx: number,
    mcpIdx: number
  ): boolean {
    const tip = landmarks[tipIdx];
    const pip = landmarks[pipIdx];
    const mcp = landmarks[mcpIdx];

    // Finger is extended if tip is further from wrist than pip
    const tipDist = Math.sqrt(
      Math.pow(tip.x - landmarks[WRIST].x, 2) +
      Math.pow(tip.y - landmarks[WRIST].y, 2)
    );
    const pipDist = Math.sqrt(
      Math.pow(pip.x - landmarks[WRIST].x, 2) +
      Math.pow(pip.y - landmarks[WRIST].y, 2)
    );

    // Also check if tip is above pip (for vertical gestures)
    const tipAbovePip = tip.y < pip.y;

    return tipDist > pipDist * 1.1 || tipAbovePip;
  }

  /**
   * Check if thumb is extended
   */
  private isThumbExtended(landmarks: HandLandmark[]): boolean {
    const thumbTip = landmarks[THUMB_TIP];
    const thumbMcp = landmarks[THUMB_MCP];
    const indexMcp = landmarks[INDEX_MCP];

    // Thumb is extended if tip is far from index MCP
    const dist = Math.sqrt(
      Math.pow(thumbTip.x - indexMcp.x, 2) +
      Math.pow(thumbTip.y - indexMcp.y, 2)
    );

    return dist > 0.1;
  }

  /**
   * Check thumb direction (up or down)
   */
  private getThumbDirection(landmarks: HandLandmark[]): 'up' | 'down' | 'neutral' {
    const thumbTip = landmarks[THUMB_TIP];
    const thumbMcp = landmarks[THUMB_MCP];
    const wrist = landmarks[WRIST];

    const thumbAngle = Math.atan2(
      thumbTip.y - thumbMcp.y,
      thumbTip.x - thumbMcp.x
    ) * (180 / Math.PI);

    // Thumb pointing up (negative Y direction in image coordinates)
    if (thumbTip.y < thumbMcp.y - 0.05 && Math.abs(thumbAngle) > 45) {
      return 'up';
    }
    // Thumb pointing down
    if (thumbTip.y > thumbMcp.y + 0.05 && Math.abs(thumbAngle) > 45) {
      return 'down';
    }

    return 'neutral';
  }

  /**
   * Detect gesture from hand landmarks
   */
  public detectGesture(landmarks: HandLandmark[]): GestureResult {
    if (!landmarks || landmarks.length < 21) {
      return { gesture: 'none', confidence: 0 };
    }

    const indexExtended = this.isFingerExtended(landmarks, INDEX_TIP, INDEX_PIP, INDEX_MCP);
    const middleExtended = this.isFingerExtended(landmarks, MIDDLE_TIP, MIDDLE_PIP, MIDDLE_MCP);
    const ringExtended = this.isFingerExtended(landmarks, RING_TIP, RING_PIP, RING_MCP);
    const pinkyExtended = this.isFingerExtended(landmarks, PINKY_TIP, PINKY_PIP, PINKY_MCP);
    const thumbExtended = this.isThumbExtended(landmarks);
    const thumbDir = this.getThumbDirection(landmarks);

    let gesture: GestureType = 'none';
    let confidence = 0;

    // Closed Fist: No fingers extended
    if (!indexExtended && !middleExtended && !ringExtended && !pinkyExtended && !thumbExtended) {
      gesture = 'closed_fist';
      confidence = 0.9;
    }
    // Open Palm: All fingers extended
    else if (indexExtended && middleExtended && ringExtended && pinkyExtended) {
      gesture = 'open_palm';
      confidence = 0.9;
    }
    // Victory/Peace: Index and middle extended, others closed
    else if (indexExtended && middleExtended && !ringExtended && !pinkyExtended) {
      gesture = 'victory';
      confidence = 0.85;
    }
    // Pointing Up: Only index extended
    else if (indexExtended && !middleExtended && !ringExtended && !pinkyExtended) {
      gesture = 'pointing_up';
      confidence = 0.85;
    }
    // Thumbs Up: Only thumb extended and pointing up
    else if (thumbExtended && thumbDir === 'up' && !indexExtended && !middleExtended && !ringExtended && !pinkyExtended) {
      gesture = 'thumbs_up';
      confidence = 0.85;
    }
    // Thumbs Down: Only thumb extended and pointing down
    else if (thumbExtended && thumbDir === 'down' && !indexExtended && !middleExtended && !ringExtended && !pinkyExtended) {
      gesture = 'thumbs_down';
      confidence = 0.8;
    }
    // Rock Sign (ILoveYou): Index, pinky, and thumb extended
    else if (indexExtended && !middleExtended && !ringExtended && pinkyExtended && thumbExtended) {
      gesture = 'rock';
      confidence = 0.85;
    }

    return { gesture, confidence, landmarks };
  }

  /**
   * Confirm gesture with history to reduce false positives
   */
  public confirmGesture(gesture: GestureType): GestureType | null {
    this.gestureHistory.push(gesture);

    if (this.gestureHistory.length > this.HISTORY_SIZE) {
      this.gestureHistory.shift();
    }

    // Check if all recent gestures are the same
    if (this.gestureHistory.length === this.HISTORY_SIZE) {
      const allSame = this.gestureHistory.every(g => g === gesture);
      if (allSame && gesture !== 'none') {
        const now = Date.now();
        if (now - this.lastGestureTime > this.COOLDOWN_MS) {
          this.lastGestureTime = now;
          this.gestureHistory = [];
          return gesture;
        }
      }
    }

    return null;
  }

  /**
   * Reset gesture history
   */
  public reset(): void {
    this.gestureHistory = [];
  }

  /**
   * Map gesture to action description
   */
  public getGestureInfo(gesture: GestureType): { icon: string; color: string; text: string; textFa: string } {
    const gestureMap: Record<GestureType, { icon: string; color: string; text: string; textFa: string }> = {
      closed_fist: { icon: 'hand-back-left', color: '#4CAF50', text: 'Play', textFa: 'پخش' },
      open_palm: { icon: 'hand-wave', color: '#FF9800', text: 'Pause', textFa: 'توقف' },
      victory: { icon: 'hand-peace', color: '#9C27B0', text: 'Next', textFa: 'بعدی' },
      pointing_up: { icon: 'hand-pointing-up', color: '#2196F3', text: 'Previous', textFa: 'قبلی' },
      thumbs_up: { icon: 'thumb-up', color: '#00BCD4', text: 'Vol +', textFa: 'صدا +' },
      thumbs_down: { icon: 'thumb-down', color: '#00BCD4', text: 'Vol -', textFa: 'صدا -' },
      rock: { icon: 'hand-peace', color: '#E91E63', text: 'Toggle', textFa: 'تغییر' },
      none: { icon: 'hand-wave', color: '#666', text: 'Show gesture', textFa: 'ژست نشان دهید' },
    };

    return gestureMap[gesture];
  }
}

export const gestureService = new GestureService();
export default gestureService;
