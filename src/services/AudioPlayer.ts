import { Audio, AVPlaybackStatus } from 'expo-av';
import { Song, musicService } from './MusicService';

export type RepeatMode = 'off' | 'all' | 'one';

export interface PlayerState {
  isPlaying: boolean;
  currentSong: Song | null;
  position: number;
  duration: number;
  volume: number;
  isShuffled: boolean;
  repeatMode: RepeatMode;
  queue: Song[];
  queueIndex: number;
}

type PlayerListener = (state: PlayerState) => void;

class AudioPlayer {
  private sound: Audio.Sound | null = null;
  private state: PlayerState = {
    isPlaying: false,
    currentSong: null,
    position: 0,
    duration: 0,
    volume: 1.0,
    isShuffled: false,
    repeatMode: 'off',
    queue: [],
    queueIndex: -1,
  };
  private listeners: Set<PlayerListener> = new Set();
  private originalQueue: Song[] = [];

  constructor() {
    this.initAudio();
  }

  private async initAudio() {
    try {
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
        staysActiveInBackground: true,
        playsInSilentModeIOS: true,
        shouldDuckAndroid: true,
        playThroughEarpieceAndroid: false,
      });
    } catch (error) {
      console.error('Error initializing audio:', error);
    }
  }

  subscribe(listener: PlayerListener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  }

  private notifyListeners() {
    for (const listener of this.listeners) {
      listener({ ...this.state });
    }
  }

  private onPlaybackStatusUpdate = (status: AVPlaybackStatus) => {
    if (!status.isLoaded) {
      if (status.error) {
        console.error('Playback error:', status.error);
      }
      return;
    }

    this.state.isPlaying = status.isPlaying;
    this.state.position = status.positionMillis;
    this.state.duration = status.durationMillis || 0;
    this.state.volume = status.volume;

    // Handle song end
    if (status.didJustFinish && !status.isLooping) {
      this.handleSongEnd();
    }

    this.notifyListeners();
  };

  private async handleSongEnd() {
    if (this.state.repeatMode === 'one') {
      await this.seekTo(0);
      await this.play();
    } else {
      await this.next();
    }
  }

  async loadSong(song: Song): Promise<void> {
    try {
      // Unload previous sound
      if (this.sound) {
        await this.sound.unloadAsync();
        this.sound = null;
      }

      // Load new sound
      const { sound } = await Audio.Sound.createAsync(
        { uri: song.uri },
        { shouldPlay: false, volume: this.state.volume },
        this.onPlaybackStatusUpdate
      );

      this.sound = sound;
      this.state.currentSong = song;
      this.state.position = 0;

      // Add to recent
      await musicService.addToRecent(song.id);

      this.notifyListeners();
    } catch (error) {
      console.error('Error loading song:', error);
    }
  }

  async play(): Promise<void> {
    if (this.sound) {
      await this.sound.playAsync();
      this.state.isPlaying = true;
      this.notifyListeners();
    }
  }

  async pause(): Promise<void> {
    if (this.sound) {
      await this.sound.pauseAsync();
      this.state.isPlaying = false;
      this.notifyListeners();
    }
  }

  async togglePlayPause(): Promise<void> {
    if (this.state.isPlaying) {
      await this.pause();
    } else {
      await this.play();
    }
  }

  async stop(): Promise<void> {
    if (this.sound) {
      await this.sound.stopAsync();
      await this.sound.setPositionAsync(0);
      this.state.isPlaying = false;
      this.state.position = 0;
      this.notifyListeners();
    }
  }

  async seekTo(position: number): Promise<void> {
    if (this.sound) {
      await this.sound.setPositionAsync(position);
      this.state.position = position;
      this.notifyListeners();
    }
  }

  async setVolume(volume: number): Promise<void> {
    const clampedVolume = Math.max(0, Math.min(1, volume));
    if (this.sound) {
      await this.sound.setVolumeAsync(clampedVolume);
    }
    this.state.volume = clampedVolume;
    this.notifyListeners();
  }

  async volumeUp(): Promise<number> {
    const newVolume = Math.min(1, this.state.volume + 0.1);
    await this.setVolume(newVolume);
    return newVolume;
  }

  async volumeDown(): Promise<number> {
    const newVolume = Math.max(0, this.state.volume - 0.1);
    await this.setVolume(newVolume);
    return newVolume;
  }

  // Queue management
  setQueue(songs: Song[], startIndex: number = 0): void {
    this.originalQueue = [...songs];
    this.state.queue = this.state.isShuffled ? this.shuffleArray([...songs]) : [...songs];
    this.state.queueIndex = startIndex;
    this.notifyListeners();
  }

  async playFromQueue(index: number): Promise<void> {
    if (index >= 0 && index < this.state.queue.length) {
      this.state.queueIndex = index;
      await this.loadSong(this.state.queue[index]);
      await this.play();
    }
  }

  async playSong(song: Song, queue?: Song[]): Promise<void> {
    if (queue) {
      const index = queue.findIndex(s => s.id === song.id);
      this.setQueue(queue, index >= 0 ? index : 0);
    } else if (this.state.queue.length === 0) {
      this.setQueue([song], 0);
    }

    await this.loadSong(song);
    await this.play();
  }

  async next(): Promise<void> {
    if (this.state.queue.length === 0) return;

    let nextIndex = this.state.queueIndex + 1;

    if (nextIndex >= this.state.queue.length) {
      if (this.state.repeatMode === 'all') {
        nextIndex = 0;
      } else {
        // End of queue
        await this.stop();
        return;
      }
    }

    await this.playFromQueue(nextIndex);
  }

  async previous(): Promise<void> {
    if (this.state.queue.length === 0) return;

    // If more than 3 seconds into song, restart it
    if (this.state.position > 3000) {
      await this.seekTo(0);
      return;
    }

    let prevIndex = this.state.queueIndex - 1;

    if (prevIndex < 0) {
      if (this.state.repeatMode === 'all') {
        prevIndex = this.state.queue.length - 1;
      } else {
        prevIndex = 0;
      }
    }

    await this.playFromQueue(prevIndex);
  }

  // Shuffle
  toggleShuffle(): boolean {
    this.state.isShuffled = !this.state.isShuffled;

    if (this.state.isShuffled) {
      const currentSong = this.state.queue[this.state.queueIndex];
      const shuffled = this.shuffleArray([...this.originalQueue]);
      // Move current song to front
      const currentIndex = shuffled.findIndex(s => s.id === currentSong?.id);
      if (currentIndex > 0) {
        [shuffled[0], shuffled[currentIndex]] = [shuffled[currentIndex], shuffled[0]];
      }
      this.state.queue = shuffled;
      this.state.queueIndex = 0;
    } else {
      const currentSong = this.state.queue[this.state.queueIndex];
      this.state.queue = [...this.originalQueue];
      this.state.queueIndex = this.state.queue.findIndex(s => s.id === currentSong?.id);
      if (this.state.queueIndex < 0) this.state.queueIndex = 0;
    }

    this.notifyListeners();
    return this.state.isShuffled;
  }

  private shuffleArray<T>(array: T[]): T[] {
    for (let i = array.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [array[i], array[j]] = [array[j], array[i]];
    }
    return array;
  }

  // Repeat
  cycleRepeatMode(): RepeatMode {
    const modes: RepeatMode[] = ['off', 'all', 'one'];
    const currentIndex = modes.indexOf(this.state.repeatMode);
    this.state.repeatMode = modes[(currentIndex + 1) % modes.length];
    this.notifyListeners();
    return this.state.repeatMode;
  }

  setRepeatMode(mode: RepeatMode): void {
    this.state.repeatMode = mode;
    this.notifyListeners();
  }

  // Getters
  getState(): PlayerState {
    return { ...this.state };
  }

  getCurrentSong(): Song | null {
    return this.state.currentSong;
  }

  isPlaying(): boolean {
    return this.state.isPlaying;
  }

  getQueue(): Song[] {
    return this.state.queue;
  }

  // Cleanup
  async release(): Promise<void> {
    if (this.sound) {
      await this.sound.unloadAsync();
      this.sound = null;
    }
  }
}

export const audioPlayer = new AudioPlayer();
export default audioPlayer;
