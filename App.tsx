import React, { useState, useEffect, useCallback, useRef } from 'react';
import { StatusBar } from 'expo-status-bar';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  FlatList,
  TextInput,
  Modal,
  Alert,
  Animated,
  Dimensions,
  NativeSyntheticEvent,
  PermissionsAndroid,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons, Ionicons } from '@expo/vector-icons';
import Slider from '@react-native-community/slider';

import musicService, { Song, Album, Artist, Playlist } from './src/services/MusicService';
import audioPlayer, { PlayerState, RepeatMode } from './src/services/AudioPlayer';
import CameraGestureView, { GestureEvent } from './src/components/CameraGestureView';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

type TabType = 'songs' | 'albums' | 'artists' | 'playlists' | 'gesture';

function formatTime(ms: number): string {
  if (!ms || isNaN(ms)) return '0:00';
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

export default function App() {
  const [songs, setSongs] = useState<Song[]>([]);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [artists, setArtists] = useState<Artist[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [playerState, setPlayerState] = useState<PlayerState>(audioPlayer.getState());
  const [activeTab, setActiveTab] = useState<TabType>('songs');
  const [showPlayer, setShowPlayer] = useState(false);
  const [showQueue, setShowQueue] = useState(false);
  const [showPlaylistModal, setShowPlaylistModal] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [selectedSongForPlaylist, setSelectedSongForPlaylist] = useState<Song | null>(null);
  const [showAddToPlaylistModal, setShowAddToPlaylistModal] = useState(false);
  const [gestureEnabled, setGestureEnabled] = useState(true);
  const [lastGestureAction, setLastGestureAction] = useState('');
  const [cameraPermission, setCameraPermission] = useState(false);
  const gestureAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    loadMusic();
    requestCameraPermission();
    const unsubscribe = audioPlayer.subscribe(setPlayerState);
    return () => { unsubscribe(); audioPlayer.release(); };
  }, []);

  const requestCameraPermission = async () => {
    if (Platform.OS === 'android') {
      try {
        const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA);
        setCameraPermission(granted === PermissionsAndroid.RESULTS.GRANTED);
      } catch (err) { console.log('Camera permission error:', err); }
    }
  };

  const loadMusic = async () => {
    setIsLoading(true);
    try {
      const loadedSongs = await musicService.loadAllMusic();
      setSongs(loadedSongs);
      setAlbums(musicService.getAllAlbums());
      setArtists(musicService.getAllArtists());
      setPlaylists(musicService.getAllPlaylists());
    } catch (error) { console.error('Error loading music:', error); }
    setIsLoading(false);
  };

  const handleGestureDetected = useCallback(async (event: NativeSyntheticEvent<GestureEvent>) => {
    if (!gestureEnabled) return;
    const { action, gesture, confidence } = event.nativeEvent;
    if (action === 'none') return;
    setLastGestureAction(`${gesture} (${Math.round(confidence * 100)}%)`);
    Animated.sequence([
      Animated.timing(gestureAnim, { toValue: 1, duration: 200, useNativeDriver: true }),
      Animated.delay(1000),
      Animated.timing(gestureAnim, { toValue: 0, duration: 300, useNativeDriver: true }),
    ]).start();
    try {
      switch (action) {
        case 'play': await audioPlayer.play(); break;
        case 'pause': await audioPlayer.pause(); break;
        case 'toggle': await audioPlayer.togglePlayPause(); break;
        case 'next': await audioPlayer.next(); break;
        case 'previous': await audioPlayer.previous(); break;
        case 'volumeUp': await audioPlayer.volumeUp(); break;
        case 'volumeDown': await audioPlayer.volumeDown(); break;
      }
    } catch (error) { console.error('Gesture action error:', error); }
  }, [gestureEnabled]);

  const playSong = async (song: Song, songList?: Song[]) => {
    await audioPlayer.playSong(song, songList || songs);
    setShowPlayer(true);
  };

  const toggleFavorite = async (songId: string) => {
    await musicService.toggleFavorite(songId);
    setSongs([...songs]);
  };

  const createPlaylist = async () => {
    if (newPlaylistName.trim()) {
      await musicService.createPlaylist(newPlaylistName.trim());
      setPlaylists(musicService.getAllPlaylists());
      setNewPlaylistName('');
      setShowPlaylistModal(false);
    }
  };

  const deletePlaylist = async (id: string) => {
    Alert.alert('Delete Playlist', 'Are you sure?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        await musicService.deletePlaylist(id);
        setPlaylists(musicService.getAllPlaylists());
      }},
    ]);
  };

  const addToPlaylist = async (playlistId: string) => {
    if (selectedSongForPlaylist) {
      await musicService.addToPlaylist(playlistId, selectedSongForPlaylist);
      setPlaylists(musicService.getAllPlaylists());
      setShowAddToPlaylistModal(false);
      setSelectedSongForPlaylist(null);
    }
  };

  const filteredSongs = searchQuery ? musicService.searchSongs(searchQuery) : songs;

  const renderSongItem = ({ item }: { item: Song }) => (
    <TouchableOpacity
      style={[styles.songItem, playerState.currentSong?.id === item.id && styles.songItemActive]}
      onPress={() => playSong(item, filteredSongs)}
      onLongPress={() => { setSelectedSongForPlaylist(item); setShowAddToPlaylistModal(true); }}
    >
      <View style={styles.songIcon}>
        <MaterialCommunityIcons
          name={playerState.currentSong?.id === item.id && playerState.isPlaying ? 'music-note' : 'music'}
          size={24} color={playerState.currentSong?.id === item.id ? '#4CAF50' : '#888'}
        />
      </View>
      <View style={styles.songInfo}>
        <Text style={styles.songTitle} numberOfLines={1}>{item.title}</Text>
        <Text style={styles.songArtist} numberOfLines={1}>{item.artist}</Text>
      </View>
      <Text style={styles.songDuration}>{formatTime(item.duration)}</Text>
      <TouchableOpacity style={styles.favoriteBtn} onPress={() => toggleFavorite(item.id)}>
        <MaterialCommunityIcons
          name={musicService.isFavorite(item.id) ? 'heart' : 'heart-outline'}
          size={22} color={musicService.isFavorite(item.id) ? '#E91E63' : '#666'}
        />
      </TouchableOpacity>
    </TouchableOpacity>
  );

  const renderAlbumItem = ({ item }: { item: Album }) => (
    <TouchableOpacity style={styles.albumItem} onPress={() => { audioPlayer.playSong(item.songs[0], item.songs); setShowPlayer(true); }}>
      <View style={styles.albumCover}><MaterialCommunityIcons name="album" size={40} color="#4CAF50" /></View>
      <Text style={styles.albumName} numberOfLines={1}>{item.name}</Text>
      <Text style={styles.albumArtist} numberOfLines={1}>{item.artist}</Text>
      <Text style={styles.albumSongs}>{item.songs.length} songs</Text>
    </TouchableOpacity>
  );

  const renderArtistItem = ({ item }: { item: Artist }) => (
    <TouchableOpacity style={styles.artistItem} onPress={() => { audioPlayer.playSong(item.songs[0], item.songs); setShowPlayer(true); }}>
      <View style={styles.artistAvatar}><MaterialCommunityIcons name="account-music" size={32} color="#9C27B0" /></View>
      <View style={styles.artistInfo}>
        <Text style={styles.artistName}>{item.name}</Text>
        <Text style={styles.artistStats}>{item.songs.length} songs</Text>
      </View>
    </TouchableOpacity>
  );

  const renderPlaylistItem = ({ item }: { item: Playlist }) => (
    <TouchableOpacity style={styles.playlistItem}
      onPress={() => { if (item.songs.length > 0) { audioPlayer.playSong(item.songs[0], item.songs); setShowPlayer(true); } }}
      onLongPress={() => deletePlaylist(item.id)}>
      <View style={styles.playlistCover}><MaterialCommunityIcons name="playlist-music" size={32} color="#FF9800" /></View>
      <View style={styles.playlistInfo}>
        <Text style={styles.playlistName}>{item.name}</Text>
        <Text style={styles.playlistSongs}>{item.songs.length} songs</Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color="#666" />
    </TouchableOpacity>
  );

  const renderMiniPlayer = () => {
    if (!playerState.currentSong) return null;
    return (
      <TouchableOpacity style={styles.miniPlayer} onPress={() => setShowPlayer(true)} activeOpacity={0.9}>
        <View style={styles.miniPlayerProgress}>
          <View style={[styles.miniPlayerProgressBar, { width: `${(playerState.position / (playerState.duration || 1)) * 100}%` }]} />
        </View>
        <View style={styles.miniPlayerContent}>
          <View style={styles.miniPlayerIcon}><MaterialCommunityIcons name="music-circle" size={44} color="#4CAF50" /></View>
          <View style={styles.miniPlayerInfo}>
            <Text style={styles.miniPlayerTitle} numberOfLines={1}>{playerState.currentSong.title}</Text>
            <Text style={styles.miniPlayerArtist} numberOfLines={1}>{playerState.currentSong.artist}</Text>
          </View>
          <TouchableOpacity style={styles.miniPlayerBtn} onPress={() => audioPlayer.previous()}><Ionicons name="play-skip-back" size={24} color="#fff" /></TouchableOpacity>
          <TouchableOpacity style={styles.miniPlayerPlayBtn} onPress={() => audioPlayer.togglePlayPause()}>
            <Ionicons name={playerState.isPlaying ? 'pause' : 'play'} size={28} color="#fff" />
          </TouchableOpacity>
          <TouchableOpacity style={styles.miniPlayerBtn} onPress={() => audioPlayer.next()}><Ionicons name="play-skip-forward" size={24} color="#fff" /></TouchableOpacity>
        </View>
      </TouchableOpacity>
    );
  };

  const renderFullPlayer = () => (
    <Modal visible={showPlayer} animationType="slide" presentationStyle="fullScreen" onRequestClose={() => setShowPlayer(false)}>
      <SafeAreaView style={styles.fullPlayer}>
        <View style={styles.fullPlayerHeader}>
          <TouchableOpacity onPress={() => setShowPlayer(false)}><Ionicons name="chevron-down" size={28} color="#fff" /></TouchableOpacity>
          <Text style={styles.fullPlayerHeaderTitle}>Now Playing</Text>
          <TouchableOpacity onPress={() => setShowQueue(true)}><MaterialCommunityIcons name="playlist-music" size={28} color="#fff" /></TouchableOpacity>
        </View>
        <View style={styles.fullPlayerArt}><MaterialCommunityIcons name="music-circle" size={200} color="#4CAF50" /></View>
        <View style={styles.fullPlayerInfo}>
          <Text style={styles.fullPlayerTitle} numberOfLines={2}>{playerState.currentSong?.title || 'No song'}</Text>
          <Text style={styles.fullPlayerArtist}>{playerState.currentSong?.artist || 'Unknown'}</Text>
        </View>
        <View style={styles.progressContainer}>
          <Slider style={styles.progressSlider} minimumValue={0} maximumValue={playerState.duration || 1} value={playerState.position}
            onSlidingComplete={(v) => audioPlayer.seekTo(v)} minimumTrackTintColor="#4CAF50" maximumTrackTintColor="#333" thumbTintColor="#4CAF50" />
          <View style={styles.progressTime}>
            <Text style={styles.timeText}>{formatTime(playerState.position)}</Text>
            <Text style={styles.timeText}>{formatTime(playerState.duration)}</Text>
          </View>
        </View>
        <View style={styles.fullPlayerControls}>
          <TouchableOpacity onPress={() => audioPlayer.toggleShuffle()}>
            <MaterialCommunityIcons name="shuffle" size={26} color={playerState.isShuffled ? '#4CAF50' : '#888'} />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => audioPlayer.previous()}><Ionicons name="play-skip-back" size={36} color="#fff" /></TouchableOpacity>
          <TouchableOpacity style={styles.fullPlayerPlayBtn} onPress={() => audioPlayer.togglePlayPause()}>
            <Ionicons name={playerState.isPlaying ? 'pause' : 'play'} size={42} color="#fff" />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => audioPlayer.next()}><Ionicons name="play-skip-forward" size={36} color="#fff" /></TouchableOpacity>
          <TouchableOpacity onPress={() => audioPlayer.cycleRepeatMode()}>
            <MaterialCommunityIcons name={playerState.repeatMode === 'one' ? 'repeat-once' : 'repeat'} size={26} color={playerState.repeatMode !== 'off' ? '#4CAF50' : '#888'} />
          </TouchableOpacity>
        </View>
        <View style={styles.volumeContainer}>
          <Ionicons name="volume-low" size={20} color="#888" />
          <Slider style={styles.volumeSlider} minimumValue={0} maximumValue={1} value={playerState.volume}
            onValueChange={(v) => audioPlayer.setVolume(v)} minimumTrackTintColor="#4CAF50" maximumTrackTintColor="#333" thumbTintColor="#4CAF50" />
          <Ionicons name="volume-high" size={20} color="#888" />
        </View>
        <View style={styles.extraControls}>
          {playerState.currentSong && (
            <TouchableOpacity style={styles.extraBtn} onPress={() => toggleFavorite(playerState.currentSong!.id)}>
              <MaterialCommunityIcons name={musicService.isFavorite(playerState.currentSong.id) ? 'heart' : 'heart-outline'}
                size={26} color={musicService.isFavorite(playerState.currentSong.id) ? '#E91E63' : '#888'} />
            </TouchableOpacity>
          )}
          <TouchableOpacity style={styles.extraBtn} onPress={() => { if (playerState.currentSong) { setSelectedSongForPlaylist(playerState.currentSong); setShowAddToPlaylistModal(true); } }}>
            <MaterialCommunityIcons name="playlist-plus" size={26} color="#888" />
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </Modal>
  );

  const renderQueueModal = () => (
    <Modal visible={showQueue} animationType="slide" transparent onRequestClose={() => setShowQueue(false)}>
      <View style={styles.queueModal}>
        <View style={styles.queueHeader}>
          <Text style={styles.queueTitle}>Queue ({playerState.queue.length})</Text>
          <TouchableOpacity onPress={() => setShowQueue(false)}><Ionicons name="close" size={28} color="#fff" /></TouchableOpacity>
        </View>
        <FlatList data={playerState.queue} keyExtractor={(item) => item.id}
          renderItem={({ item, index }) => (
            <TouchableOpacity style={[styles.queueItem, index === playerState.queueIndex && styles.queueItemActive]} onPress={() => audioPlayer.playFromQueue(index)}>
              <Text style={styles.queueIndex}>{index + 1}</Text>
              <View style={styles.queueInfo}>
                <Text style={styles.queueSongTitle} numberOfLines={1}>{item.title}</Text>
                <Text style={styles.queueSongArtist} numberOfLines={1}>{item.artist}</Text>
              </View>
              {index === playerState.queueIndex && <MaterialCommunityIcons name="music-note" size={20} color="#4CAF50" />}
            </TouchableOpacity>
          )}
        />
      </View>
    </Modal>
  );

  const renderGestureTab = () => (
    <View style={styles.gestureContainer}>
      {cameraPermission ? (
        <>
          <View style={styles.cameraContainer}>
            <CameraGestureView style={styles.camera} onGestureDetected={handleGestureDetected} />
          </View>
          <Animated.View style={[styles.gestureFeedback, { opacity: gestureAnim }]} pointerEvents="none">
            <Text style={styles.gestureFeedbackText}>{lastGestureAction}</Text>
          </Animated.View>
          <View style={styles.gestureToggle}>
            <Text style={styles.gestureToggleText}>Gesture Control</Text>
            <TouchableOpacity style={[styles.gestureToggleBtn, gestureEnabled && styles.gestureToggleBtnActive]} onPress={() => setGestureEnabled(!gestureEnabled)}>
              <Text style={styles.gestureToggleBtnText}>{gestureEnabled ? 'ON' : 'OFF'}</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.gestureGuide}>
            <Text style={styles.gestureGuideTitle}>Gestures:</Text>
            <View style={styles.gestureGuideRow}><Text style={styles.gestureGuideItem}>✊ Fist = Play</Text><Text style={styles.gestureGuideItem}>🖐 Palm = Pause</Text></View>
            <View style={styles.gestureGuideRow}><Text style={styles.gestureGuideItem}>✌️ Peace = Next</Text><Text style={styles.gestureGuideItem}>☝️ Point = Prev</Text></View>
            <View style={styles.gestureGuideRow}><Text style={styles.gestureGuideItem}>👍 Like = Vol+</Text><Text style={styles.gestureGuideItem}>👎 Dislike = Vol-</Text></View>
            <View style={styles.gestureGuideRow}><Text style={styles.gestureGuideItem}>🤟 ILY = Toggle</Text></View>
          </View>
        </>
      ) : (
        <View style={styles.permissionPrompt}>
          <MaterialCommunityIcons name="camera-off" size={80} color="#666" />
          <Text style={styles.permissionText}>Camera permission required</Text>
          <TouchableOpacity style={styles.permissionBtn} onPress={requestCameraPermission}><Text style={styles.permissionBtnText}>Grant Permission</Text></TouchableOpacity>
        </View>
      )}
    </View>
  );

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#4CAF50" />
        <Text style={styles.loadingText}>Loading music...</Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Music Player</Text>
        <TouchableOpacity onPress={loadMusic}><Ionicons name="refresh" size={24} color="#fff" /></TouchableOpacity>
      </View>

      {activeTab === 'songs' && (
        <View style={styles.searchContainer}>
          <Ionicons name="search" size={20} color="#888" />
          <TextInput style={styles.searchInput} placeholder="Search songs..." placeholderTextColor="#666" value={searchQuery} onChangeText={setSearchQuery} />
          {searchQuery.length > 0 && <TouchableOpacity onPress={() => setSearchQuery('')}><Ionicons name="close-circle" size={20} color="#888" /></TouchableOpacity>}
        </View>
      )}

      <View style={styles.tabs}>
        {[
          { id: 'songs', icon: 'music-note', label: 'Songs' },
          { id: 'albums', icon: 'album', label: 'Albums' },
          { id: 'artists', icon: 'account-music', label: 'Artists' },
          { id: 'playlists', icon: 'playlist-music', label: 'Lists' },
          { id: 'gesture', icon: 'hand-wave', label: 'Gesture' },
        ].map((tab) => (
          <TouchableOpacity key={tab.id} style={[styles.tab, activeTab === tab.id && styles.tabActive]} onPress={() => setActiveTab(tab.id as TabType)}>
            <MaterialCommunityIcons name={tab.icon as any} size={22} color={activeTab === tab.id ? '#4CAF50' : '#888'} />
            <Text style={[styles.tabText, activeTab === tab.id && styles.tabTextActive]}>{tab.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.content}>
        {activeTab === 'songs' && (
          <FlatList data={filteredSongs} keyExtractor={(item) => item.id} renderItem={renderSongItem} contentContainerStyle={styles.listContent}
            ListEmptyComponent={<View style={styles.emptyState}><MaterialCommunityIcons name="music-off" size={60} color="#666" /><Text style={styles.emptyText}>No songs found</Text></View>}
          />
        )}
        {activeTab === 'albums' && (
          <FlatList data={albums} keyExtractor={(item) => item.id} renderItem={renderAlbumItem} numColumns={2} contentContainerStyle={styles.albumsGrid}
            ListEmptyComponent={<View style={styles.emptyState}><MaterialCommunityIcons name="album" size={60} color="#666" /><Text style={styles.emptyText}>No albums</Text></View>}
          />
        )}
        {activeTab === 'artists' && (
          <FlatList data={artists} keyExtractor={(item) => item.id} renderItem={renderArtistItem} contentContainerStyle={styles.listContent}
            ListEmptyComponent={<View style={styles.emptyState}><MaterialCommunityIcons name="account-music" size={60} color="#666" /><Text style={styles.emptyText}>No artists</Text></View>}
          />
        )}
        {activeTab === 'playlists' && (
          <View style={styles.playlistsContainer}>
            <TouchableOpacity style={styles.createPlaylistBtn} onPress={() => setShowPlaylistModal(true)}>
              <Ionicons name="add-circle" size={24} color="#4CAF50" /><Text style={styles.createPlaylistText}>Create Playlist</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.playlistItem} onPress={() => { const f = musicService.getFavorites(); if (f.length > 0) { audioPlayer.playSong(f[0], f); setShowPlayer(true); } }}>
              <View style={[styles.playlistCover, { backgroundColor: '#E91E631A' }]}><MaterialCommunityIcons name="heart" size={32} color="#E91E63" /></View>
              <View style={styles.playlistInfo}><Text style={styles.playlistName}>Favorites</Text><Text style={styles.playlistSongs}>{musicService.getFavorites().length} songs</Text></View>
              <Ionicons name="chevron-forward" size={20} color="#666" />
            </TouchableOpacity>
            <TouchableOpacity style={styles.playlistItem} onPress={() => { const r = musicService.getRecentSongs(); if (r.length > 0) { audioPlayer.playSong(r[0], r); setShowPlayer(true); } }}>
              <View style={[styles.playlistCover, { backgroundColor: '#2196F31A' }]}><MaterialCommunityIcons name="history" size={32} color="#2196F3" /></View>
              <View style={styles.playlistInfo}><Text style={styles.playlistName}>Recent</Text><Text style={styles.playlistSongs}>{musicService.getRecentSongs().length} songs</Text></View>
              <Ionicons name="chevron-forward" size={20} color="#666" />
            </TouchableOpacity>
            <FlatList data={playlists} keyExtractor={(item) => item.id} renderItem={renderPlaylistItem} contentContainerStyle={styles.playlistsList} />
          </View>
        )}
        {activeTab === 'gesture' && renderGestureTab()}
      </View>

      {!showPlayer && renderMiniPlayer()}
      {renderFullPlayer()}
      {renderQueueModal()}

      <Modal visible={showPlaylistModal} transparent animationType="fade" onRequestClose={() => setShowPlaylistModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Create Playlist</Text>
            <TextInput style={styles.modalInput} placeholder="Name" placeholderTextColor="#666" value={newPlaylistName} onChangeText={setNewPlaylistName} />
            <View style={styles.modalButtons}>
              <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setShowPlaylistModal(false)}><Text style={styles.modalCancelText}>Cancel</Text></TouchableOpacity>
              <TouchableOpacity style={styles.modalCreateBtn} onPress={createPlaylist}><Text style={styles.modalCreateText}>Create</Text></TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={showAddToPlaylistModal} transparent animationType="slide" onRequestClose={() => setShowAddToPlaylistModal(false)}>
        <View style={styles.addToPlaylistModal}>
          <View style={styles.addToPlaylistHeader}>
            <Text style={styles.addToPlaylistTitle}>Add to Playlist</Text>
            <TouchableOpacity onPress={() => setShowAddToPlaylistModal(false)}><Ionicons name="close" size={28} color="#fff" /></TouchableOpacity>
          </View>
          <FlatList data={playlists} keyExtractor={(item) => item.id}
            renderItem={({ item }) => (
              <TouchableOpacity style={styles.addToPlaylistItem} onPress={() => addToPlaylist(item.id)}>
                <MaterialCommunityIcons name="playlist-music" size={24} color="#FF9800" /><Text style={styles.addToPlaylistItemText}>{item.name}</Text>
              </TouchableOpacity>
            )}
            ListEmptyComponent={<Text style={styles.noPlaylistsText}>No playlists</Text>}
          />
        </View>
      </Modal>
    </SafeAreaView>
  );
}

// Modern Glassmorphism Theme - Black & Emerald Green
const COLORS = {
  bg: '#000000',
  bgSecondary: '#050505',
  glass: 'rgba(255, 255, 255, 0.03)',
  glassBorder: 'rgba(0, 230, 118, 0.15)',
  glassLight: 'rgba(255, 255, 255, 0.06)',
  glassMedium: 'rgba(255, 255, 255, 0.08)',
  accent: '#00E676',
  accentDark: '#00C853',
  accentGlow: 'rgba(0, 230, 118, 0.2)',
  accentSoft: 'rgba(0, 230, 118, 0.1)',
  text: '#FFFFFF',
  textSecondary: 'rgba(255, 255, 255, 0.6)',
  textMuted: 'rgba(255, 255, 255, 0.35)',
  heart: '#FF1744',
  purple: '#AA00FF',
  blue: '#00B0FF',
  orange: '#FF9100',
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  loadingContainer: { flex: 1, backgroundColor: COLORS.bg, alignItems: 'center', justifyContent: 'center' },
  loadingText: { color: COLORS.textSecondary, fontSize: 16, marginTop: 16, fontWeight: '300', letterSpacing: 1 },

  // Header - Glass effect
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    backgroundColor: COLORS.glass,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.glassBorder,
  },
  headerTitle: { color: COLORS.accent, fontSize: 26, fontWeight: '700', letterSpacing: 0.5 },

  // Search - Glass input
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.glass,
    marginHorizontal: 16,
    marginBottom: 12,
    paddingHorizontal: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
  },
  searchInput: { flex: 1, color: COLORS.text, fontSize: 16, paddingVertical: 14, marginLeft: 10, fontWeight: '400' },

  // Tabs - Glass pills
  tabs: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    marginBottom: 12,
    paddingVertical: 8,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    marginHorizontal: 4,
    borderRadius: 14,
    backgroundColor: COLORS.glass,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  tabActive: {
    backgroundColor: COLORS.accentSoft,
    borderColor: COLORS.glassBorder,
  },
  tabText: { color: COLORS.textMuted, fontSize: 10, marginTop: 4, fontWeight: '500', letterSpacing: 0.5 },
  tabTextActive: { color: COLORS.accent },

  content: { flex: 1 },
  listContent: { paddingBottom: 100, paddingTop: 8 },

  // Song Item - Glass card
  songItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    marginHorizontal: 12,
    marginVertical: 4,
    borderRadius: 16,
    backgroundColor: COLORS.glass,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  songItemActive: {
    backgroundColor: COLORS.accentSoft,
    borderColor: COLORS.glassBorder,
  },
  songIcon: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: COLORS.glassMedium,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
  },
  songInfo: { flex: 1, marginLeft: 14 },
  songTitle: { color: COLORS.text, fontSize: 15, fontWeight: '600', letterSpacing: 0.3 },
  songArtist: { color: COLORS.textSecondary, fontSize: 13, marginTop: 3, fontWeight: '400' },
  songDuration: { color: COLORS.textMuted, fontSize: 12, marginRight: 8, fontWeight: '500' },
  favoriteBtn: { padding: 10 },

  // Albums Grid - Glass cards
  albumsGrid: { paddingHorizontal: 8, paddingBottom: 100, paddingTop: 8 },
  albumItem: {
    flex: 1,
    margin: 6,
    padding: 14,
    backgroundColor: COLORS.glass,
    borderRadius: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
  },
  albumCover: {
    width: 100,
    height: 100,
    borderRadius: 16,
    backgroundColor: COLORS.glassMedium,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
  },
  albumName: { color: COLORS.text, fontSize: 14, fontWeight: '600', textAlign: 'center', letterSpacing: 0.3 },
  albumArtist: { color: COLORS.textSecondary, fontSize: 12, marginTop: 4, fontWeight: '400' },
  albumSongs: { color: COLORS.accent, fontSize: 11, marginTop: 6, fontWeight: '500' },

  // Artist Item - Glass card
  artistItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginHorizontal: 12,
    marginVertical: 4,
    borderRadius: 16,
    backgroundColor: COLORS.glass,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
  },
  artistAvatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: COLORS.glassMedium,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: COLORS.purple,
  },
  artistInfo: { flex: 1, marginLeft: 14 },
  artistName: { color: COLORS.text, fontSize: 16, fontWeight: '600', letterSpacing: 0.3 },
  artistStats: { color: COLORS.textSecondary, fontSize: 13, marginTop: 3 },

  // Playlists - Glass cards
  playlistsContainer: { flex: 1, paddingTop: 8 },
  createPlaylistBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 12,
    marginBottom: 12,
    paddingHorizontal: 20,
    paddingVertical: 18,
    backgroundColor: COLORS.accentSoft,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
  },
  createPlaylistText: { color: COLORS.accent, fontSize: 16, fontWeight: '600', marginLeft: 12, letterSpacing: 0.3 },
  playlistItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginHorizontal: 12,
    marginVertical: 4,
    borderRadius: 16,
    backgroundColor: COLORS.glass,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
  },
  playlistCover: {
    width: 52,
    height: 52,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 145, 0, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 145, 0, 0.3)',
  },
  playlistInfo: { flex: 1, marginLeft: 14 },
  playlistName: { color: COLORS.text, fontSize: 15, fontWeight: '600', letterSpacing: 0.3 },
  playlistSongs: { color: COLORS.textSecondary, fontSize: 13, marginTop: 3 },
  playlistsList: { paddingBottom: 100 },

  // Empty State
  emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 100 },
  emptyText: { color: COLORS.textMuted, fontSize: 16, marginTop: 20, fontWeight: '400', letterSpacing: 0.5 },

  // Mini Player - Glass bar
  miniPlayer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: COLORS.glassMedium,
    borderTopWidth: 1,
    borderTopColor: COLORS.glassBorder,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  miniPlayerProgress: { height: 3, backgroundColor: COLORS.glass, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  miniPlayerProgressBar: { height: 3, backgroundColor: COLORS.accent, borderTopLeftRadius: 20 },
  miniPlayerContent: { flexDirection: 'row', alignItems: 'center', padding: 10 },
  miniPlayerIcon: { marginRight: 10 },
  miniPlayerInfo: { flex: 1 },
  miniPlayerTitle: { color: COLORS.text, fontSize: 14, fontWeight: '600', letterSpacing: 0.3 },
  miniPlayerArtist: { color: COLORS.textSecondary, fontSize: 12, marginTop: 2 },
  miniPlayerBtn: { padding: 10 },
  miniPlayerPlayBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 6,
    shadowColor: COLORS.accent,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 8,
  },

  // Full Player - Glass overlay
  fullPlayer: { flex: 1, backgroundColor: COLORS.bg },
  fullPlayerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 18,
    backgroundColor: COLORS.glass,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.glassBorder,
  },
  fullPlayerHeaderTitle: { color: COLORS.accent, fontSize: 16, fontWeight: '600', letterSpacing: 1 },
  fullPlayerArt: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 50,
    marginHorizontal: 40,
    marginTop: 20,
    borderRadius: 30,
    backgroundColor: COLORS.glass,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
  },
  fullPlayerInfo: { paddingHorizontal: 30, alignItems: 'center', marginTop: 10 },
  fullPlayerTitle: { color: COLORS.text, fontSize: 24, fontWeight: '700', textAlign: 'center', letterSpacing: 0.5 },
  fullPlayerArtist: { color: COLORS.textSecondary, fontSize: 16, marginTop: 10, fontWeight: '400' },

  progressContainer: { paddingHorizontal: 24, marginTop: 30 },
  progressSlider: { width: '100%', height: 40 },
  progressTime: { flexDirection: 'row', justifyContent: 'space-between', marginTop: -8 },
  timeText: { color: COLORS.textMuted, fontSize: 12, fontWeight: '500' },

  fullPlayerControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 30,
    marginTop: 20,
    marginHorizontal: 20,
    paddingVertical: 20,
    backgroundColor: COLORS.glass,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
  },
  fullPlayerPlayBtn: {
    width: 74,
    height: 74,
    borderRadius: 37,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: COLORS.accent,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.5,
    shadowRadius: 12,
    elevation: 10,
  },

  volumeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 24,
    marginTop: 30,
    marginHorizontal: 20,
    paddingVertical: 16,
    backgroundColor: COLORS.glass,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
  },
  volumeSlider: { flex: 1, marginHorizontal: 12 },

  extraControls: { flexDirection: 'row', justifyContent: 'center', marginTop: 30 },
  extraBtn: {
    padding: 16,
    marginHorizontal: 8,
    backgroundColor: COLORS.glass,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
  },

  // Queue Modal - Glass sheet
  queueModal: {
    flex: 1,
    backgroundColor: COLORS.bgSecondary,
    marginTop: 100,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    borderBottomWidth: 0,
  },
  queueHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingVertical: 20,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.glassBorder,
    backgroundColor: COLORS.glass,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
  },
  queueTitle: { color: COLORS.accent, fontSize: 18, fontWeight: '700', letterSpacing: 0.5 },
  queueItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 14,
    marginHorizontal: 12,
    marginVertical: 4,
    borderRadius: 14,
    backgroundColor: COLORS.glass,
  },
  queueItemActive: {
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
  },
  queueIndex: { color: COLORS.textMuted, fontSize: 14, width: 30, fontWeight: '600' },
  queueInfo: { flex: 1 },
  queueSongTitle: { color: COLORS.text, fontSize: 14, fontWeight: '500' },
  queueSongArtist: { color: COLORS.textSecondary, fontSize: 12, marginTop: 2 },

  // Gesture Tab - Glass panels
  gestureContainer: { flex: 1, paddingTop: 8 },
  cameraContainer: {
    margin: 16,
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: COLORS.glass,
    borderWidth: 2,
    borderColor: COLORS.glassBorder,
  },
  camera: { height: 280 },
  gestureFeedback: { position: 'absolute', top: '40%', left: 0, right: 0, alignItems: 'center' },
  gestureFeedbackText: {
    backgroundColor: COLORS.accent,
    color: COLORS.bg,
    fontSize: 18,
    fontWeight: '700',
    paddingHorizontal: 28,
    paddingVertical: 14,
    borderRadius: 28,
    letterSpacing: 0.5,
    overflow: 'hidden',
  },
  gestureToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 16,
    marginBottom: 16,
    padding: 18,
    backgroundColor: COLORS.glass,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
  },
  gestureToggleText: { color: COLORS.text, fontSize: 16, fontWeight: '500' },
  gestureToggleBtn: {
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: COLORS.glassMedium,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
  },
  gestureToggleBtnActive: {
    backgroundColor: COLORS.accent,
    borderColor: COLORS.accent,
  },
  gestureToggleBtnText: { color: COLORS.text, fontWeight: '700', letterSpacing: 0.5 },
  gestureGuide: {
    marginHorizontal: 16,
    padding: 20,
    backgroundColor: COLORS.glass,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
  },
  gestureGuideTitle: { color: COLORS.accent, fontSize: 16, fontWeight: '700', marginBottom: 16, textAlign: 'center', letterSpacing: 0.5 },
  gestureGuideRow: { flexDirection: 'row', justifyContent: 'space-around', marginBottom: 10 },
  gestureGuideItem: { color: COLORS.textSecondary, fontSize: 14, fontWeight: '500' },

  // Permission Prompt
  permissionPrompt: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40 },
  permissionText: { color: COLORS.textSecondary, fontSize: 16, textAlign: 'center', marginTop: 24, fontWeight: '400', lineHeight: 24 },
  permissionBtn: {
    backgroundColor: COLORS.accent,
    paddingHorizontal: 36,
    paddingVertical: 16,
    borderRadius: 28,
    marginTop: 24,
    shadowColor: COLORS.accent,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 8,
  },
  permissionBtnText: { color: COLORS.bg, fontSize: 16, fontWeight: '700', letterSpacing: 0.5 },

  // Modals - Glass overlays
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', alignItems: 'center', justifyContent: 'center' },
  modalContent: {
    backgroundColor: COLORS.bgSecondary,
    borderRadius: 24,
    padding: 28,
    width: '85%',
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
  },
  modalTitle: { color: COLORS.accent, fontSize: 20, fontWeight: '700', marginBottom: 20, textAlign: 'center', letterSpacing: 0.5 },
  modalInput: {
    backgroundColor: COLORS.glass,
    color: COLORS.text,
    padding: 16,
    borderRadius: 14,
    fontSize: 16,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
  },
  modalButtons: { flexDirection: 'row', justifyContent: 'space-between' },
  modalCancelBtn: {
    flex: 1,
    padding: 16,
    marginRight: 8,
    borderRadius: 14,
    backgroundColor: COLORS.glass,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
  },
  modalCancelText: { color: COLORS.textSecondary, textAlign: 'center', fontWeight: '600' },
  modalCreateBtn: {
    flex: 1,
    padding: 16,
    marginLeft: 8,
    borderRadius: 14,
    backgroundColor: COLORS.accent,
  },
  modalCreateText: { color: COLORS.bg, textAlign: 'center', fontWeight: '700' },

  // Add to Playlist Modal
  addToPlaylistModal: {
    flex: 1,
    backgroundColor: COLORS.bgSecondary,
    marginTop: 200,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    borderBottomWidth: 0,
  },
  addToPlaylistHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingVertical: 20,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.glassBorder,
    backgroundColor: COLORS.glass,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
  },
  addToPlaylistTitle: { color: COLORS.accent, fontSize: 18, fontWeight: '700', letterSpacing: 0.5 },
  addToPlaylistItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 18,
    marginHorizontal: 12,
    marginVertical: 4,
    borderRadius: 14,
    backgroundColor: COLORS.glass,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
  },
  addToPlaylistItemText: { color: COLORS.text, fontSize: 16, marginLeft: 14, fontWeight: '500' },
  noPlaylistsText: { color: COLORS.textMuted, textAlign: 'center', marginTop: 50, fontSize: 15 },
});
