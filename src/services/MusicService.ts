import * as MediaLibrary from 'expo-media-library';
import AsyncStorage from '@react-native-async-storage/async-storage';

export interface Song {
  id: string;
  uri: string;
  filename: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  albumArt?: string;
  createdAt: number;
}

export interface Album {
  id: string;
  name: string;
  artist: string;
  songs: Song[];
  coverArt?: string;
}

export interface Artist {
  id: string;
  name: string;
  songs: Song[];
  albums: Album[];
}

export interface Playlist {
  id: string;
  name: string;
  songs: Song[];
  createdAt: number;
}

const PLAYLISTS_KEY = '@playlists';
const FAVORITES_KEY = '@favorites';
const RECENT_KEY = '@recent_songs';

class MusicService {
  private songs: Song[] = [];
  private albums: Map<string, Album> = new Map();
  private artists: Map<string, Artist> = new Map();
  private playlists: Playlist[] = [];
  private favorites: Set<string> = new Set();
  private recentSongs: string[] = [];

  async requestPermission(): Promise<boolean> {
    const { status } = await MediaLibrary.requestPermissionsAsync();
    return status === 'granted';
  }

  async loadAllMusic(): Promise<Song[]> {
    const hasPermission = await this.requestPermission();
    if (!hasPermission) {
      console.log('Permission denied');
      return [];
    }

    try {
      let allAssets: MediaLibrary.Asset[] = [];
      let hasMore = true;
      let endCursor: string | undefined;

      while (hasMore) {
        const result = await MediaLibrary.getAssetsAsync({
          mediaType: MediaLibrary.MediaType.audio,
          first: 500,
          after: endCursor,
          sortBy: [MediaLibrary.SortBy.default],
        });

        allAssets = [...allAssets, ...result.assets];
        hasMore = result.hasNextPage;
        endCursor = result.endCursor;
      }

      this.songs = allAssets.map((asset) => this.assetToSong(asset));
      this.organizeByAlbumAndArtist();

      // Load saved data
      await this.loadPlaylists();
      await this.loadFavorites();
      await this.loadRecentSongs();

      console.log(`Loaded ${this.songs.length} songs`);
      return this.songs;
    } catch (error) {
      console.error('Error loading music:', error);
      return [];
    }
  }

  private assetToSong(asset: MediaLibrary.Asset): Song {
    // Parse filename for title/artist if metadata not available
    const filename = asset.filename || 'Unknown';
    const nameWithoutExt = filename.replace(/\.[^/.]+$/, '');

    // Try to extract artist - title from filename (common format: "Artist - Title.mp3")
    let title = nameWithoutExt;
    let artist = 'Unknown Artist';

    if (nameWithoutExt.includes(' - ')) {
      const parts = nameWithoutExt.split(' - ');
      artist = parts[0].trim();
      title = parts.slice(1).join(' - ').trim();
    }

    return {
      id: asset.id,
      uri: asset.uri,
      filename: filename,
      title: title,
      artist: artist,
      album: 'Unknown Album',
      duration: asset.duration * 1000, // Convert to ms
      createdAt: asset.creationTime,
    };
  }

  private organizeByAlbumAndArtist(): void {
    this.albums.clear();
    this.artists.clear();

    for (const song of this.songs) {
      // Organize by album
      const albumKey = `${song.album}-${song.artist}`;
      if (!this.albums.has(albumKey)) {
        this.albums.set(albumKey, {
          id: albumKey,
          name: song.album,
          artist: song.artist,
          songs: [],
        });
      }
      this.albums.get(albumKey)!.songs.push(song);

      // Organize by artist
      if (!this.artists.has(song.artist)) {
        this.artists.set(song.artist, {
          id: song.artist,
          name: song.artist,
          songs: [],
          albums: [],
        });
      }
      this.artists.get(song.artist)!.songs.push(song);
    }

    // Add albums to artists
    for (const album of this.albums.values()) {
      const artist = this.artists.get(album.artist);
      if (artist) {
        artist.albums.push(album);
      }
    }
  }

  // Getters
  getAllSongs(): Song[] {
    return this.songs;
  }

  getAllAlbums(): Album[] {
    return Array.from(this.albums.values());
  }

  getAllArtists(): Artist[] {
    return Array.from(this.artists.values());
  }

  getSongById(id: string): Song | undefined {
    return this.songs.find(s => s.id === id);
  }

  searchSongs(query: string): Song[] {
    const lowerQuery = query.toLowerCase();
    return this.songs.filter(song =>
      song.title.toLowerCase().includes(lowerQuery) ||
      song.artist.toLowerCase().includes(lowerQuery) ||
      song.album.toLowerCase().includes(lowerQuery)
    );
  }

  // Playlists
  async loadPlaylists(): Promise<void> {
    try {
      const data = await AsyncStorage.getItem(PLAYLISTS_KEY);
      if (data) {
        this.playlists = JSON.parse(data);
      }
    } catch (error) {
      console.error('Error loading playlists:', error);
    }
  }

  async savePlaylists(): Promise<void> {
    try {
      await AsyncStorage.setItem(PLAYLISTS_KEY, JSON.stringify(this.playlists));
    } catch (error) {
      console.error('Error saving playlists:', error);
    }
  }

  getAllPlaylists(): Playlist[] {
    return this.playlists;
  }

  async createPlaylist(name: string): Promise<Playlist> {
    const playlist: Playlist = {
      id: Date.now().toString(),
      name,
      songs: [],
      createdAt: Date.now(),
    };
    this.playlists.push(playlist);
    await this.savePlaylists();
    return playlist;
  }

  async deletePlaylist(id: string): Promise<void> {
    this.playlists = this.playlists.filter(p => p.id !== id);
    await this.savePlaylists();
  }

  async addToPlaylist(playlistId: string, song: Song): Promise<void> {
    const playlist = this.playlists.find(p => p.id === playlistId);
    if (playlist && !playlist.songs.find(s => s.id === song.id)) {
      playlist.songs.push(song);
      await this.savePlaylists();
    }
  }

  async removeFromPlaylist(playlistId: string, songId: string): Promise<void> {
    const playlist = this.playlists.find(p => p.id === playlistId);
    if (playlist) {
      playlist.songs = playlist.songs.filter(s => s.id !== songId);
      await this.savePlaylists();
    }
  }

  // Favorites
  async loadFavorites(): Promise<void> {
    try {
      const data = await AsyncStorage.getItem(FAVORITES_KEY);
      if (data) {
        this.favorites = new Set(JSON.parse(data));
      }
    } catch (error) {
      console.error('Error loading favorites:', error);
    }
  }

  async saveFavorites(): Promise<void> {
    try {
      await AsyncStorage.setItem(FAVORITES_KEY, JSON.stringify([...this.favorites]));
    } catch (error) {
      console.error('Error saving favorites:', error);
    }
  }

  isFavorite(songId: string): boolean {
    return this.favorites.has(songId);
  }

  async toggleFavorite(songId: string): Promise<boolean> {
    if (this.favorites.has(songId)) {
      this.favorites.delete(songId);
    } else {
      this.favorites.add(songId);
    }
    await this.saveFavorites();
    return this.favorites.has(songId);
  }

  getFavorites(): Song[] {
    return this.songs.filter(s => this.favorites.has(s.id));
  }

  // Recent songs
  async loadRecentSongs(): Promise<void> {
    try {
      const data = await AsyncStorage.getItem(RECENT_KEY);
      if (data) {
        this.recentSongs = JSON.parse(data);
      }
    } catch (error) {
      console.error('Error loading recent songs:', error);
    }
  }

  async addToRecent(songId: string): Promise<void> {
    this.recentSongs = this.recentSongs.filter(id => id !== songId);
    this.recentSongs.unshift(songId);
    this.recentSongs = this.recentSongs.slice(0, 50); // Keep last 50
    try {
      await AsyncStorage.setItem(RECENT_KEY, JSON.stringify(this.recentSongs));
    } catch (error) {
      console.error('Error saving recent songs:', error);
    }
  }

  getRecentSongs(): Song[] {
    return this.recentSongs
      .map(id => this.songs.find(s => s.id === id))
      .filter((s): s is Song => s !== undefined);
  }
}

export const musicService = new MusicService();
export default musicService;
