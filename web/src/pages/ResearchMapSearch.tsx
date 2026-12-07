import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type TouchEvent } from 'react';
import { wrapCarouselPosition } from '../data/carouselLoop';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router-dom';
import { openApplyComingSoon } from '../components/ApplyComingSoonSheet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Banknote,
  BookOpen,
  Bus,
  Check,
  GraduationCap,
  LocateFixed,
  Map as MapIcon,
  Satellite,
  PanelBottomClose,
  PanelBottomOpen,
  MapPin,
  Plus,
  Search as SearchIcon,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Star,
  Users,
  Wifi,
  Armchair,
  WashingMachine,
  BedDouble,
  Heart,
  X
} from 'lucide-react';
import { CustomSelect } from '../components/CustomSelect';
import { PropertySocialLinks } from '../components/PropertySocialLinks';
import { NearbySearchControls } from '../components/NearbySearchControls';
import { addWitsCampusLayer } from '../components/witsCampusLayer';
import { addUniversityCampusLayer } from '../components/universityCampusLayer';
import universityCampusData from '../data/universityCampuses.json';
import { bindMapZoomGestures, MAP_ZOOM_OPTIONS } from '../components/mapZoom';
import { addMapBasemap, type MapView } from '../components/mapBasemap';
import { WITS_CAMPUSES, campusFocusPoints, type CampusFocus } from '../data/witsCampuses';
import records from '../data/researchProperties.json';
import { parseOfferings } from '../data/researchOfferings';
import { researchFallbackImage, researchImages } from '../data/researchMedia';
import { extractMinPrice, researchPriceSummary } from '../data/researchPricing';
import { useResearchSelection } from '../data/researchSelection';
import { getRoomRates } from '../data/roomRates';
import { matchResearchProperty, readSearchCriteria, saveSearchCriteria, type ResearchMatch, type SearchCriteria } from '../data/researchMatch';
import { matchesSelectedRoomTypes, parseRoomTypes, ROOM_TYPE_OPTIONS, type RoomTypeFilter } from '../data/roomTypeFilter';
import { getPropertyReviews } from '../data/propertyReviews';
import { readLocalReviewComments, saveLocalReviewComments, type LocalReviewComment } from '../data/localReviewComments';
import { AREA_CENTRES, distanceKm, withinBounds, UNIVERSITIES, isNearUniversity, getPropertyUniversities, type Coordinates, type MapBounds } from '../data/mapLocations';
import { useNearbyLocation } from '../data/useNearbyLocation';
import { compareResidenceDistance, nearbyLocationMessage, residenceDistanceLabel } from '../data/nearbyLocation';
import './airbnb-home.css';
import '../components/StudentReviews.css';
import './research-map-search.css';

const MAP_PREFERENCES = [
  { id: 'nsfas', label: 'NSFAS Approved', icon: GraduationCap },
  { id: 'shuttle', label: 'Free Shuttle', icon: Bus },
  { id: 'wifi', label: 'Wi-Fi', icon: Wifi },
  { id: 'security', label: '24/7 Security', icon: ShieldCheck },
  { id: 'study', label: 'Study Desks', icon: BookOpen },
  { id: 'furniture', label: 'Furnished', icon: Armchair },
  { id: 'laundry', label: 'Laundry', icon: WashingMachine },
];

type ResearchProperty = (typeof records)[number];
const johannesburg: Coordinates = [-26.19, 28.04];

function hasCoordinates(item: ResearchProperty): boolean {
  return typeof item.latitude === 'number' && typeof item.longitude === 'number';
}

function position(item: ResearchProperty): Coordinates {
  return [item.latitude!, item.longitude!];
}

export function MapPropertySheet({ item, match, onExited, saved, compared, image }: {
  item: ResearchProperty;
  match: ResearchMatch;
  onExited: () => void;
  saved: ReturnType<typeof useResearchSelection>;
  compared: ReturnType<typeof useResearchSelection>;
  image?: string;
}) {
  const [closing, setClosing] = useState(false);
  const [showAllReviews, setShowAllReviews] = useState(false);
  const [localComments, setLocalComments] = useState<LocalReviewComment[]>(() => readLocalReviewComments(item.id));
  const [commentFormOpen, setCommentFormOpen] = useState(false);
  const [commentName, setCommentName] = useState('');
  const [commentRating, setCommentRating] = useState(5);
  const [commentText, setCommentText] = useState('');
  const [commentMessage, setCommentMessage] = useState('');
  const closingRef = useRef(false);
  const panelRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const timerRef = useRef<number | null>(null);
  const price = researchPriceSummary(item.advertisedPrice);
  const rates = getRoomRates(item.id);
  const offerings = parseOfferings(item);
  const reviews = getPropertyReviews(item.id, item.name, item.locality);
  const isSaved = saved.ids.includes(item.id);
  const isCompared = compared.ids.includes(item.id);

  const submitComment = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const author = commentName.trim();
    const text = commentText.trim();
    if (author.length < 2 || text.length < 10) {
      setCommentMessage('Enter your name and a comment of at least 10 characters.');
      return;
    }
    const comment: LocalReviewComment = {
      id: typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : String(Date.now()),
      author: author.slice(0, 40),
      rating: commentRating,
      text: text.slice(0, 1000),
      date: new Intl.DateTimeFormat('en-ZA', { month: 'long', year: 'numeric' }).format(new Date()),
    };
    const next = [comment, ...localComments];
    if (!saveLocalReviewComments(item.id, next)) {
      setCommentMessage('Your browser could not save the comment. Please try again.');
      return;
    }
    setLocalComments(next);
    setCommentText('');
    setCommentFormOpen(false);
    setCommentMessage('Your comment was saved on this device.');
  };

  const removeComment = (commentId: string) => {
    const next = localComments.filter(comment => comment.id !== commentId);
    if (!saveLocalReviewComments(item.id, next)) {
      setCommentMessage('Your browser could not remove the comment. Please try again.');
      return;
    }
    setLocalComments(next);
    setCommentMessage('Comment removed from this device.');
  };

  const dismiss = () => {
    if (closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    timerRef.current = window.setTimeout(onExited, 240);
  };

  useEffect(() => {
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); dismiss(); }
      if (event.key !== 'Tab' || !panelRef.current) return;
      const controls = [...panelRef.current.querySelectorAll<HTMLElement>('button:not(:disabled), a[href]')];
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  return createPortal(<div className={`map-detail-layer ${closing ? 'is-closing' : ''}`}>
    <div className="map-detail-backdrop" onClick={dismiss} />
    <section ref={panelRef} className="map-detail-sheet" role="dialog" aria-modal="true" aria-labelledby="map-detail-title">
      <div className="map-detail-handle" aria-hidden="true" />
      <div className="map-detail-topline">
        <span>Property preview</span>
        <div className="map-detail-actions">
          <button type="button" onClick={() => saved.toggle(item.id)} aria-pressed={isSaved}><Heart size={16} fill={isSaved ? 'currentColor' : 'none'} /> {isSaved ? 'Saved' : 'Save'}</button>
          <button type="button" onClick={() => compared.toggle(item.id)} disabled={!isCompared && compared.ids.length >= 3} aria-pressed={isCompared}><Plus size={16} /> {isCompared ? 'Comparing' : 'Compare'}</button>
          <button type="button" className="map-detail-apply" onClick={() => openApplyComingSoon(item.name)}>Apply now →</button>
        </div>
        <button ref={closeRef} type="button" className="map-detail-close" onClick={dismiss} aria-label="Close property preview"><X size={19} /></button>
      </div>
      <div className="map-detail-content">
        <div className="map-detail-media">
          <img src={image || researchImages(item.id)[0]} onError={event => { event.currentTarget.src = researchFallbackImage; }} alt={`Illustrative accommodation image for ${item.name}`} />
          <span>Illustrative image</span>
        </div>
        <div className="map-detail-info">
          <div className="map-detail-heading">
            <div>
              <span className="map-detail-provider">{item.provider || 'Student accommodation'}</span>
              <h2 id="map-detail-title">{item.name}</h2>
              <p><MapPin size={14} /> {item.locality.split(',')[0]} <span>·</span> <Star size={13} fill="currentColor" /> {reviews.ratingFormatted} example rating</p>
            </div>
            <strong className="map-detail-price">{price?.label ?? 'Ask for rates'}<small>{price ? 'Advertised monthly range' : 'Rent not published'}</small></strong>
          </div>

          {match.score !== null && <div className="map-detail-match">
            <div><strong>✦ {match.score}% preference fit</strong><span>{match.matched} of {match.total} selected criteria supported{match.unknown ? ` · ${match.unknown} need confirmation` : ''}</span></div>
            <ul>{match.reasons.map((reason, index) => <li key={`${reason.text}-${index}`} className={`is-${reason.status}`}><span aria-hidden="true">{reason.status === 'match' ? '✓' : reason.status === 'miss' ? '×' : '?'}</span>{reason.text}</li>)}</ul>
          </div>}

          <div className="map-detail-section">
            <h3>Room prices</h3>
            {rates.length ? <div className="map-detail-rates">{rates.map(rate => <div key={`${rate.category}-${rate.name}`} className="map-detail-rate">
              <span>{rate.name}<small>{rate.basis}{rate.period ? ` · ${rate.period}` : ''}{rate.note ? ` · ${rate.note}` : ''}</small></span>
              <strong>{rate.monthly}<small>{rate.period ? '' : '/mo'}</small></strong>
            </div>)}</div> : <p>Room-specific rates are not published. Ask the provider for the current price of your preferred room.</p>}
          </div>

          <section className="map-detail-section student-reviews-card map-detail-reviews" aria-labelledby="map-detail-reviews-title">
            <div className="student-reviews-header"><h3 id="map-detail-reviews-title" className="student-reviews-title">Student reviews</h3></div>
            <div className="student-reviews-summary">
              <div className="student-reviews-score-col">
                <span className="student-reviews-big-score">{reviews.ratingFormatted}</span>
                <span className="student-reviews-star-row"><Star size={15} fill="currentColor" /> {reviews.ratingFormatted}</span>
                <span className="student-reviews-count-text">Example rating</span>
              </div>
              <div className="student-reviews-bars-col">{reviews.distribution.map(bar => <div className="student-reviews-bar-row" key={bar.stars}>
                <span className="student-reviews-bar-label">{bar.stars}★</span>
                <span className="student-reviews-track"><span className="student-reviews-fill" style={{ display: 'block', width: `${bar.percent}%` }} /></span>
              </div>)}</div>
            </div>
            <p className="map-detail-reviews-note">The rating and example comments below are illustrative; they are not verified student reviews for this property.</p>
            {localComments.length > 0 && <div className="map-detail-local-comments">
              <h4>Comments saved on this device</h4>
              <div className="student-reviews-list">{localComments.map(comment => <article className="student-review-item" key={comment.id}>
                <div className="student-review-head"><span className="student-review-avatar">{comment.author.slice(0, 2).toUpperCase()}</span><span className="student-review-author-info"><strong className="student-review-author-name">{comment.author}</strong><span className="student-review-date">{comment.date}</span></span><span className="student-review-rating"><Star size={14} fill="currentColor" /> {comment.rating}</span></div>
                <p className="student-review-text">{comment.text}</p>
                <button type="button" className="map-detail-remove-comment" onClick={() => removeComment(comment.id)} aria-label={`Remove comment by ${comment.author}`}>Remove</button>
              </article>)}</div>
            </div>}
            <div className="student-reviews-list">{reviews.reviews.slice(0, showAllReviews ? undefined : 2).map((review, index) => <article className="student-review-item" key={`${review.author}-${index}`}>
              <div className="student-review-head"><span className="student-review-avatar">{review.author.split(/\s+/).map(part => part[0]).join('').slice(0, 2).toUpperCase()}</span><span className="student-review-author-info"><strong className="student-review-author-name">{review.author}</strong><span className="student-review-date">{review.date} · Example</span></span><span className="student-review-rating"><Star size={14} fill="currentColor" /> {review.rating}</span></div>
              <p className="student-review-text">{review.text}</p>
            </article>)}</div>
            {reviews.reviews.length > 2 && <button type="button" className="student-reviews-toggle-btn" onClick={() => setShowAllReviews(value => !value)} aria-expanded={showAllReviews}>{showAllReviews ? 'Show fewer examples ↑' : `Read all ${reviews.reviews.length} examples ↓`}</button>}
            <div className="map-detail-comment-action">
              <button type="button" onClick={() => { setCommentFormOpen(value => !value); setCommentMessage(''); }} aria-expanded={commentFormOpen}>{commentFormOpen ? 'Cancel' : 'Write a comment'}</button>
              <span>Comments are saved on this device only.</span>
            </div>
            {commentFormOpen && <form className="map-detail-comment-form" onSubmit={submitComment}>
              <label>Your name<input value={commentName} onChange={event => setCommentName(event.target.value)} minLength={2} maxLength={40} required placeholder="Name or initials" /></label>
              <label>Rating<select value={commentRating} onChange={event => setCommentRating(Number(event.target.value))}>{[5, 4, 3, 2, 1].map(value => <option key={value} value={value}>{value} star{value === 1 ? '' : 's'}</option>)}</select></label>
              <label className="map-detail-comment-text">Your comment<textarea value={commentText} onChange={event => setCommentText(event.target.value)} minLength={10} maxLength={1000} required rows={4} placeholder="What should other students know?" /></label>
              <button type="submit">Post comment on this device</button>
            </form>}
            {commentMessage && <p className="map-detail-comment-message" role="status">{commentMessage}</p>}
          </section>

          <div className="map-detail-section">
            <h3>At a glance</h3>
            <div className="map-detail-chips">{offerings.roomTypes.map(type => <span key={type}>{type}</span>)}{offerings.keyOfferings.filter(offering => offering.available).slice(0, 4).map(offering => <span key={offering.id}>{offering.name}</span>)}</div>
            <p>{item.rooms || 'Ask the provider for room configuration and availability.'}</p>
          </div>

          <div className="map-detail-source">
            <strong>Check before you apply</strong>
            <p>{item.advertisedPrice}</p>
            {item.pricePeriod && <small>{item.pricePeriod}</small>}
          </div>

        </div>
      </div>
    </section>
  </div>, document.body);
}

function ResearchPins({ items, selectedId, focusSelected = true, center, targetZoom = 12, userPosition, radiusKm, onSelect, onViewChange, campusFocus, showWitsCampuses, mapView }: {
  items: ResearchProperty[];
  selectedId: string | null;
  focusSelected?: boolean;
  center: Coordinates;
  targetZoom?: number;
  userPosition: Coordinates | null;
  radiusKm: number;
  onSelect: (id: string) => void;
  onViewChange: (bounds: MapBounds) => void;
  campusFocus: CampusFocus | null;
  showWitsCampuses: boolean;
  mapView: MapView;
}) {
  const element = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const markers = useRef<L.LayerGroup | null>(null);
  const pinMarkers = useRef<{ marker: L.Marker; ids: string[] }[]>([]);
  const campuses = useRef<ReturnType<typeof addWitsCampusLayer> | null>(null);
  const basemap = useRef<ReturnType<typeof addMapBasemap> | null>(null);
  const selectRef = useRef(onSelect);
  const viewRef = useRef(onViewChange);
  selectRef.current = onSelect;
  viewRef.current = onViewChange;

  useEffect(() => {
    if (!element.current) return;
    const instance = L.map(element.current, MAP_ZOOM_OPTIONS).setView(johannesburg, 12);
    const removeZoomGestures = bindMapZoomGestures(instance);
    basemap.current = addMapBasemap(instance);
    L.control.zoom({ position: 'topright' }).addTo(instance);
    campuses.current = addWitsCampusLayer(instance);
    const universityGrounds = addUniversityCampusLayer(instance);
    markers.current = L.layerGroup().addTo(instance);
    const reportBounds = () => {
      const bounds = instance.getBounds();
      viewRef.current({ south: bounds.getSouth(), west: bounds.getWest(), north: bounds.getNorth(), east: bounds.getEast() });
    };
    instance.on('dragend zoomend', reportBounds);
    map.current = instance;
    window.setTimeout(() => instance.invalidateSize(), 0);
    return () => { universityGrounds.remove(); removeZoomGestures(); basemap.current?.remove(); basemap.current = null; campuses.current?.remove(); campuses.current = null; instance.remove(); map.current = null; markers.current = null; };
  }, []);

  useEffect(() => {
    // Leaflet owns additional classes on this element; retain them when switching.
    element.current?.classList.toggle('is-aerial', mapView === 'aerial');
    basemap.current?.setView(mapView);
  }, [mapView]);
  useEffect(() => { campuses.current?.setLabelsVisible(showWitsCampuses); }, [showWitsCampuses]);

  useEffect(() => {
    if (!map.current) return;
    if (items.length >= 1 && items.length <= 6) {
      const bounds = L.latLngBounds(items.map(position));
      const rail = document.getElementById('research-map-carousel');
      const railHeight = rail?.getAttribute('aria-hidden') === 'false' ? rail.getBoundingClientRect().height : 0;
      map.current.fitBounds(bounds.pad(0.25), {
        maxZoom: 15, paddingTopLeft: [40, 120],
        paddingBottomRight: [40, Math.min(railHeight + 24, map.current.getSize().y * .6)]
      });
    } else {
      map.current.setView(center, targetZoom);
    }
  }, [center[0], center[1], targetZoom, items]);

  useEffect(() => {
    const selected = items.find(item => item.id === selectedId);
    const instance = map.current;
    if (focusSelected && selected && hasCoordinates(selected) && instance) {
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const targetZoom = Math.max(instance.getZoom() || 12, 15);
      const targetPos = position(selected);

      let flyCenter: Coordinates = targetPos;

      const rail = document.getElementById('research-map-carousel');
      const isRailVisible = rail && rail.getAttribute('aria-hidden') !== 'true' && rail.offsetHeight > 0;

      if (isRailVisible) {
        const mapContainer = instance.getContainer();
        const mapRect = mapContainer.getBoundingClientRect();
        const railRect = rail.getBoundingClientRect();
        const selectedCard = rail.querySelector<HTMLElement>('.map-rail-card.is-selected') || rail.querySelector<HTMLElement>('.map-rail-card');
        const railTop = selectedCard ? (selectedCard.getBoundingClientRect().top - mapRect.top) : (railRect.top - mapRect.top);
        const containerSize = instance.getSize();
        const containerCenter = containerSize.divideBy(2);

        // Top filter bar / controls bottom boundary relative to map container
        const topControls = document.querySelector('.fullscreen-map-top') || document.querySelector('.map-top-filter-bar');
        const topOffset = topControls ? Math.max(topControls.getBoundingClientRect().bottom - mapRect.top, 0) : 80;

        // When the carousel covers the bottom portion of the map (mobile or desktop)
        if (railTop > topOffset + 60 && railTop < containerSize.y) {
          // Center the price pin in the upper visible map zone between the top bar and carousel
          const visibleCenterY = (topOffset + railTop) / 2;
          const targetPoint = L.point(containerCenter.x, visibleCenterY);

          const projectedTarget = instance.project(targetPos, targetZoom);
          const offset = containerCenter.subtract(targetPoint);
          const projectedCenter = projectedTarget.add(offset);
          const offsetLatLng = instance.unproject(projectedCenter, targetZoom);
          flyCenter = [offsetLatLng.lat, offsetLatLng.lng];
        }
      }

      instance.flyTo(flyCenter, targetZoom, {
        animate: !reduceMotion,
        duration: 0.45
      });
    }
  }, [selectedId, items, focusSelected]);

  useEffect(() => {
    const instance = map.current;
    if (!instance || !campusFocus) return;
    const points = campusFocus.id === 'tut-pretoria'
      ? universityCampusData.campuses.filter(campus => campus.id === 'tut-63131200').flatMap(campus => campus.outlines.flat()) as Coordinates[]
      : showWitsCampuses ? campusFocusPoints(campusFocus.id) : [];
    if (!points.length) return;
    const rail = document.getElementById('research-map-carousel');
    const railHeight = rail?.getAttribute('aria-hidden') === 'false' ? rail.getBoundingClientRect().height : 0;
    instance.fitBounds(L.latLngBounds(points), {
      paddingTopLeft: [80, 120],
      paddingBottomRight: [30, Math.min(railHeight + 24, instance.getSize().y * .45)],
      maxZoom: 16,
      animate: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      duration: .45
    });
  }, [campusFocus, showWitsCampuses]);

  useEffect(() => {
    const group = markers.current;
    const instance = map.current;
    if (!group || !instance) return;
    group.clearLayers();
    pinMarkers.current = [];

    for (const item of items) {
      const price = researchPriceSummary(item.advertisedPrice)?.pinLabel ?? 'Rate details';
      const isSelected = selectedId === item.id;
      const icon = L.divIcon({
        className: 'accom-map-pin-shell',
        html: `<span class="accom-map-pin${isSelected ? ' is-selected' : ''}"><span aria-hidden="true">⌂</span> ${price}</span>`,
        iconSize: [112, 38],
        iconAnchor: [56, 19]
      });
      const marker = L.marker(position(item), {
        icon,
        title: `${item.name}: ${price}`,
        zIndexOffset: isSelected ? 1000 : 0
      });
      const popup = document.createElement('div');
      const name = document.createElement('strong');
      name.textContent = item.name;
      const note = document.createElement('small');
      note.textContent = `${item.locality} · ${item.coordinatePrecision || item.coordinateStatus}. Entrance not confirmed.`;
      popup.append(name, document.createElement('br'), note);
      marker.bindPopup(popup);
      marker.on('click', () => selectRef.current(item.id));
      group.addLayer(marker);
      pinMarkers.current.push({ marker, ids: [item.id] });
    }

    if (userPosition) {
      if (radiusKm > 0) L.circle(userPosition, { radius: radiusKm * 1000, color: '#1f9d5c', fillColor: '#1f9d5c', fillOpacity: 0.08, weight: 2 }).addTo(group);
      L.circleMarker(userPosition, { radius: 8, color: '#fff', weight: 3, fillColor: '#1f9d5c', fillOpacity: 1 }).bindTooltip('Your location').addTo(group);
    }
  }, [items, userPosition, radiusKm]);

  useEffect(() => {
    for (const { marker, ids } of pinMarkers.current) {
      const isSelected = selectedId !== null && ids.includes(selectedId);
      marker.getElement()?.querySelector('.accom-map-pin')?.classList.toggle('is-selected', isSelected);
      marker.setZIndexOffset(isSelected ? 1000 : 0);
    }
  }, [selectedId, items]);

  return <div ref={element} className="accom-map" role="region" aria-label="Map of researched accommodation with approximate locations" />;
}

export function ResearchMapSearch() {
  const compared = useResearchSelection('compare');
  const saved = useResearchSelection('saved');
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedUniversity, setSelectedUniversity] = useState(() => readSearchCriteria().universityId);
  const [area, setArea] = useState(() => readSearchCriteria().area);
  const [region, setRegion] = useState(() => readSearchCriteria().region);
  const [maxRent, setMaxRent] = useState(() => readSearchCriteria().maxRent ?? 12000);
  const [selectedPrefs, setSelectedPrefs] = useState<string[]>(() => readSearchCriteria().preferences);
  const [selectedRoomTypes, setSelectedRoomTypes] = useState<RoomTypeFilter[]>(() => searchParams.has('rooms') ? parseRoomTypes(searchParams.get('rooms')) : readSearchCriteria().roomTypes);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [campusFocus, setCampusFocus] = useState<CampusFocus | null>(null);
  const [campusMenuOpen, setCampusMenuOpen] = useState(false);
  const [mapView, setMapView] = useState<MapView>('street');
  const campusControlRef = useRef<HTMLDivElement>(null);
  const campusToggleRef = useRef<HTMLButtonElement>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [carouselHidden, setCarouselHidden] = useState(false);
  const railHidden = carouselHidden || detailId !== null;
  const [pendingBounds, setPendingBounds] = useState<MapBounds | null>(null);
  const [mapBounds, setMapBounds] = useState<MapBounds | null>(null);
  const location = useNearbyLocation(selectedUniversity !== 'all' || Boolean(area || region));
  const { position: userPosition, nearby, locating } = location;
  const [radiusKm, setRadiusKm] = useState(0);
  const locationMessage = nearby ? '' : nearbyLocationMessage(location);
  const railRef = useRef<HTMLDivElement>(null);
  const railPinScroll = useRef(false);
  const railTouching = useRef(false);
  const railScrollTimer = useRef<number | null>(null);
  const railRevealFrame = useRef<number | null>(null);
  useEffect(() => () => {
    if (railScrollTimer.current !== null) window.clearTimeout(railScrollTimer.current);
    if (railRevealFrame.current !== null) window.cancelAnimationFrame(railRevealFrame.current);
  }, []);
  const closeRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const regions = useMemo(() => [...new Set(records.map(item => item.region))].sort(), []);
  const allAreas = useMemo(() => [...new Set(records.map(item => item.locality.split(',')[0].trim()))].sort(), []);

  useEffect(() => {
    document.body.classList.toggle('search-drawer-open', drawerOpen);
    if (!drawerOpen) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setDrawerOpen(false); return; }
      if (event.key !== 'Tab' || !drawerRef.current) return;
      const controls = [...drawerRef.current.querySelectorAll<HTMLElement>('button:not(:disabled), select:not(:disabled), input:not(:disabled), a[href]')];
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      document.body.classList.remove('search-drawer-open');
      previousFocus?.focus();
    };
  }, [drawerOpen]);

  const togglePref = (id: string) => {
    setSelectedPrefs(prev =>
      prev.includes(id) ? prev.filter(p => p !== id) : [...prev, id]
    );
  };

  const updateRoomTypes = (next: RoomTypeFilter[]) => {
    setSelectedRoomTypes(next);
    const params = new URLSearchParams(searchParams);
    if (next.length) params.set('rooms', next.join(','));
    else params.delete('rooms');
    setSearchParams(params, { replace: true });
  };

  const toggleRoomType = (id: RoomTypeFilter) => {
    updateRoomTypes(selectedRoomTypes.includes(id) ? selectedRoomTypes.filter(type => type !== id) : [...selectedRoomTypes, id]);
  };

  const criteria = useMemo<SearchCriteria>(() => ({
    universityId: selectedUniversity, area, region, maxRent: maxRent < 12000 ? maxRent : null,
    roomTypes: selectedRoomTypes, preferences: selectedPrefs
  }), [selectedUniversity, area, region, maxRent, selectedRoomTypes, selectedPrefs]);
  useEffect(() => saveSearchCriteria(criteria), [criteria]);

  const results = useMemo(() => {
    const filtered = records.filter(item => {
      if (!matchesSelectedRoomTypes(item, selectedRoomTypes)) return false;
      if (selectedUniversity && selectedUniversity !== 'all') {
        if (!isNearUniversity(item, selectedUniversity)) return false;
      }
      if (area && !item.locality.toLocaleLowerCase().includes(area.toLocaleLowerCase())) return false;
      if (region && item.region !== region) return false;
      if (mapBounds && (!hasCoordinates(item) || !withinBounds(position(item), mapBounds))) return false;
      if (nearby && userPosition && radiusKm > 0 && (!hasCoordinates(item) || distanceKm(position(item), userPosition) > radiusKm)) return false;
      if (maxRent < 12000) {
        const minP = extractMinPrice(item.advertisedPrice);
        if (minP !== null && minP > maxRent) {
          return false;
        }
      }
      if (selectedPrefs.length > 0) {
        const offerings = parseOfferings(item);
        for (const pref of selectedPrefs) {
          switch (pref) {
            case 'nsfas':
              if (!offerings.isNsfasClaimed) return false;
              break;
            case 'shuttle':
              if (!offerings.hasTransport) return false;
              break;
            case 'wifi':
              if (!offerings.hasWifi) return false;
              break;
            case 'security':
              if (!offerings.hasSecurity && !offerings.hasBiometrics) return false;
              break;
            case 'study':
              if (!offerings.hasStudyArea) return false;
              break;
            case 'furniture':
              if (!offerings.hasFurniture) return false;
              break;
            case 'laundry':
              if (!offerings.hasLaundry) return false;
              break;
          }
        }
      }
      return true;
    });

    return filtered.sort((a, b) => {
      if (nearby && userPosition) {
        const distanceDifference = compareResidenceDistance(a, b, userPosition);
        if (distanceDifference) return distanceDifference;
      }
      if (matchResearchProperty(a, criteria).score !== null) {
        const scoreDifference = (matchResearchProperty(b, criteria).score ?? 0) - (matchResearchProperty(a, criteria).score ?? 0);
        if (scoreDifference) return scoreDifference;
      }
      return Number(hasCoordinates(b)) - Number(hasCoordinates(a));
    });
  }, [selectedUniversity, area, region, maxRent, selectedPrefs, selectedRoomTypes, mapBounds, nearby, userPosition, radiusKm, criteria]);

  const carouselResults = useMemo(() => compared.ids.length >= 3
    ? results.filter(item => compared.ids.includes(item.id)) : results, [results, compared.ids]);
  const loopCopies = carouselResults.length <= 1 ? 1 : carouselResults.length <= 3 ? 5 : 3;
  const middleCopy = Math.floor(loopCopies / 2);
  const carouselEntries = useMemo(() => Array.from({ length: loopCopies }, (_, copy) =>
    carouselResults.map(item => ({ item, copy }))).flat(), [carouselResults, loopCopies]);
  const carouselKey = carouselResults.map(item => item.id).join('|');
  useLayoutEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    const centreRail = () => {
      const cards = [...rail.querySelectorAll<HTMLElement>('[data-loop-primary="true"]')];
      const card = cards.find(item => item.classList.contains('is-selected')) || cards[0];
      if (card) rail.scrollTo({ left: card.offsetLeft - (rail.clientWidth - card.offsetWidth) / 2, behavior: 'instant' });
    };
    centreRail();
    let railWidth = rail.clientWidth;
    const observer = new ResizeObserver(() => {
      if (rail.clientWidth === railWidth) return;
      railWidth = rail.clientWidth;
      centreRail();
    });
    observer.observe(rail);
    return () => observer.disconnect();
  }, [carouselKey, middleCopy]);
  const mapped = useMemo(() => carouselResults.filter(item => hasCoordinates(item) &&
    (!compared.ids.length || compared.ids.includes(item.id) || item.id === selectedId)), [carouselResults, compared.ids, selectedId]);
  const center = useMemo<Coordinates>(() => {
    if (userPosition && nearby) return mapped.length ? position(mapped[0]) : userPosition;
    if (selectedUniversity && selectedUniversity !== 'all') {
      const uni = UNIVERSITIES.find(u => u.id === selectedUniversity);
      if (uni) return uni.position;
    }
    if (area && AREA_CENTRES[area]) return AREA_CENTRES[area];
    if (mapped.length) return position(mapped[0]);
    if (region && records.find(r => r.region === region && hasCoordinates(r))) {
      return position(records.find(r => r.region === region && hasCoordinates(r))!);
    }
    return johannesburg;
  }, [userPosition, nearby, selectedUniversity, area, mapped, region]);

  const targetZoom = useMemo(() => {
    if (selectedUniversity && selectedUniversity !== 'all') return 13;
    if (nearby) return 13;
    if (area) return 14;
    if (region) return 12;
    return 13;
  }, [selectedUniversity, nearby, area, region]);

  useEffect(() => {
    if (selectedId !== null && !carouselResults.some(item => item.id === selectedId)) setSelectedId(null);
  }, [carouselResults, selectedId]);

  function showCampus(id: string) {
    if (railScrollTimer.current !== null) window.clearTimeout(railScrollTimer.current);
    railScrollTimer.current = null;
    if (railRevealFrame.current !== null) window.cancelAnimationFrame(railRevealFrame.current);
    railRevealFrame.current = null;
    setSelectedId(null);
    setCampusFocus(previous => ({ id, request: (previous?.request ?? 0) + 1 }));
  }

  useEffect(() => {
    setCampusMenuOpen(false);
    if (selectedUniversity === 'wits') showCampus('all');
    else if (selectedUniversity === 'tut') showCampus('tut-pretoria');
    else setCampusFocus(null);
  }, [selectedUniversity]);

  useEffect(() => {
    if (!campusMenuOpen) return;
    const closeOutside = (event: PointerEvent) => {
      if (!campusControlRef.current?.contains(event.target as Node)) setCampusMenuOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setCampusMenuOpen(false);
      campusToggleRef.current?.focus();
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [campusMenuOpen]);

  function selectProperty(id: string) {
    if (railScrollTimer.current !== null) window.clearTimeout(railScrollTimer.current);
    railScrollTimer.current = null;
    setCarouselHidden(false);
    setCampusFocus(null);
    setSelectedId(id);
    if (railRevealFrame.current !== null) window.cancelAnimationFrame(railRevealFrame.current);
    // Wait for the reveal to commit, then move only the carousel, not the page.
    railRevealFrame.current = window.requestAnimationFrame(() => {
      railRevealFrame.current = null;
      const rail = railRef.current;
      const candidates = rail ? [...rail.querySelectorAll<HTMLElement>('[data-property-id]')].filter(card => card.dataset.propertyId === id) : [];
      const centre = rail ? rail.scrollLeft + rail.clientWidth / 2 : 0;
      const card = candidates.reduce<HTMLElement | null>((best, card) => !best ||
        Math.abs(card.offsetLeft + card.offsetWidth / 2 - centre) < Math.abs(best.offsetLeft + best.offsetWidth / 2 - centre) ? card : best, null)
        || document.getElementById(`research-map-${id}`)?.closest<HTMLElement>('[data-property-id]');
      if (!rail || !card) return;
      const left = card.offsetLeft - (rail.clientWidth - card.offsetWidth) / 2;
      railPinScroll.current = Math.abs(left - rail.scrollLeft) > 1;
      rail.scrollTo({
        left,
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
      });
    });
  }

  function toggleCarousel() {
    if (railScrollTimer.current !== null) window.clearTimeout(railScrollTimer.current);
    railScrollTimer.current = null;
    if (railRevealFrame.current !== null) window.cancelAnimationFrame(railRevealFrame.current);
    railRevealFrame.current = null;
    setCarouselHidden(hidden => !hidden);
  }

  function openDetail(id: string) {
    if (railScrollTimer.current !== null) window.clearTimeout(railScrollTimer.current);
    railScrollTimer.current = null;
    setCampusFocus(null);
    setSelectedId(id);
    setDetailId(id);
  }

  function onRailInteract() {
    // A swipe or wheel gesture takes over from a pending price-pin reveal.
    const rail = railRef.current;
    if (railPinScroll.current && rail) rail.scrollTo({ left: rail.scrollLeft, behavior: 'instant' });
    railPinScroll.current = false;
    if (railRevealFrame.current !== null) window.cancelAnimationFrame(railRevealFrame.current);
    railRevealFrame.current = null;
    setCampusFocus(null);
  }

  function trackRailTouch(event: TouchEvent<HTMLDivElement>) {
    railTouching.current = event.touches.length > 0;
  }

  function onRailScroll() {
    const rail = railRef.current;
    if (!rail || 'onscrollend' in rail || railHidden || campusFocus) return;
    if (railScrollTimer.current !== null) window.clearTimeout(railScrollTimer.current);
    // Older browsers need a fallback that also waits for the finger to lift.
    railScrollTimer.current = window.setTimeout(() => {
      railScrollTimer.current = null;
      if (railTouching.current) onRailScroll();
      else onRailScrollEnd();
    }, 180);
  }

  function onRailScrollEnd() {
    if (railHidden || campusFocus || railTouching.current) return;
    const rail = railRef.current;
    if (!rail || railRevealFrame.current !== null) return;

    let settledLeft = rail.scrollLeft;
    if (loopCopies > 1) {
      const primary = rail.querySelector<HTMLElement>('[data-loop-anchor="true"]');
      const previous = rail.querySelector<HTMLElement>(`[data-loop-copy="${middleCopy - 1}"]`);
      if (primary && previous) {
        const anchor = primary.offsetLeft - (rail.clientWidth - primary.offsetWidth) / 2;
        settledLeft = wrapCarouselPosition(rail.scrollLeft, anchor, primary.offsetLeft - previous.offsetLeft);
        if (Math.abs(settledLeft - rail.scrollLeft) > 1) rail.scrollTo({ left: settledLeft, behavior: 'instant' });
      }
    }
    if (railPinScroll.current) {
      railPinScroll.current = false;
      return;
    }

    const centre = settledLeft + rail.clientWidth / 2;
    const cards = [...rail.querySelectorAll<HTMLElement>('[data-property-id]')];
    const closest = cards.reduce<HTMLElement | null>((best, card) =>
      !best || Math.abs(card.offsetLeft + card.offsetWidth / 2 - centre) < Math.abs(best.offsetLeft + best.offsetWidth / 2 - centre) ? card : best, null);
    if (closest?.dataset.propertyId) setSelectedId(closest.dataset.propertyId);
  }

  function useMyLocation() {
    setSelectedUniversity('all'); setRegion(''); setArea('');
    setMapBounds(null); setPendingBounds(null); setRadiusKm(0);
    setDrawerOpen(false);
    location.requestNearby();
  }

  const activeUni = selectedUniversity !== 'all' ? UNIVERSITIES.find(u => u.id === selectedUniversity) : null;
  const activeLocationLabel = nearby ? 'Closest to you' : locating ? 'Finding your location…' : activeUni ? `Near ${activeUni.shortName}` : area || region.replace(/\s*\(.*/, '') || 'All locations';
  const activePriceLabel = maxRent < 12000 ? `≤ R${maxRent.toLocaleString('en-ZA')}` : 'Any budget';
  const activePrefsLabel = selectedPrefs.length > 0 ? `${selectedPrefs.length} pref${selectedPrefs.length > 1 ? 's' : ''}` : '';
  const activeRoomLabel = selectedRoomTypes.length === 1 ? ROOM_TYPE_OPTIONS.find(option => option.id === selectedRoomTypes[0])?.label : selectedRoomTypes.length > 1 ? `${selectedRoomTypes.length} room types` : '';

  return <div className="fullscreen-search research-map-search" aria-label="Research accommodation map search">
    <ResearchPins items={mapped} selectedId={selectedId} focusSelected={!compared.ids.length} center={center} targetZoom={targetZoom} userPosition={nearby ? userPosition : null} radiusKm={radiusKm} onSelect={selectProperty} onViewChange={setPendingBounds} campusFocus={campusFocus} showWitsCampuses={selectedUniversity === 'wits'} mapView={mapView} />
    <div className="fullscreen-map-top">
      <div className="map-view-controls">
        <button type="button" className="map-float-button map-nearby-toggle" onClick={useMyLocation} disabled={locating} aria-label="Find researched accommodation near me" aria-pressed={nearby}><LocateFixed size={20} /></button>
        <button type="button" className="map-float-button map-basemap-toggle" onClick={() => setMapView(view => view === 'street' ? 'aerial' : 'street')}
          aria-label={mapView === 'street' ? 'Switch to aerial view' : 'Switch to grey street map'}
          title={mapView === 'street' ? 'Aerial view' : 'Grey street map'} aria-pressed={mapView === 'aerial'}>
          {mapView === 'street' ? <Satellite size={20} /> : <MapIcon size={20} />}
        </button>
        <button type="button" className="map-float-button map-carousel-toggle" onClick={toggleCarousel}
          aria-label={carouselHidden ? 'Show accommodation cards' : 'Hide accommodation cards'}
          title={carouselHidden ? 'Show accommodation cards' : 'Hide accommodation cards'}
          aria-controls="research-map-carousel" aria-expanded={!railHidden}>
          {carouselHidden ? <PanelBottomOpen size={20} /> : <PanelBottomClose size={20} />}
        </button>
      </div>

      <div className="map-top-filter-bar">
        <button
          type="button"
          className="map-top-search-pill"
          onClick={() => setDrawerOpen(true)}
          aria-label="Filter accommodation by location, price, room type, and living preferences"
        >
          <SearchIcon size={15} />
          <span className="map-top-pill-label">
            {activeLocationLabel} · {activePriceLabel}{activeRoomLabel ? ` · ${activeRoomLabel}` : ''}{activePrefsLabel ? ` · ${activePrefsLabel}` : ''}
          </span>
          <span className="map-top-pill-count">{results.length}</span>
        </button>

        {/* Quick University filter chips */}
        <div className="map-top-uni-bar" role="group" aria-label="Filter by university">
          <button
            type="button"
            className={`map-top-uni-chip ${selectedUniversity === 'all' && !nearby && !locating ? 'is-active' : ''}`}
            onClick={() => { location.browseAnywhere(); setSelectedUniversity('all'); setArea(''); setRegion(''); setMapBounds(null); setPendingBounds(null); }}
          >
            <GraduationCap size={12} strokeWidth={2.4} />
            <span>All</span>
          </button>
          {UNIVERSITIES.map(u => (
            <button
              key={u.id}
              type="button"
              className={`map-top-uni-chip ${selectedUniversity === u.id ? 'is-active' : ''}`}
              onClick={() => {
                setSelectedUniversity(prev => prev === u.id ? 'all' : u.id);
                location.browseAnywhere();
                setArea(''); setRegion('');
                setMapBounds(null);
                setPendingBounds(null);
              }}
              title={u.fullName}
            >
              <GraduationCap size={12} strokeWidth={2.4} />
              <span>{u.shortName}</span>
            </button>
          ))}
        </div>
      </div>

      <button type="button" className="map-float-button map-search-trigger" onClick={() => setDrawerOpen(true)} aria-label="Search and filter options" aria-expanded={drawerOpen}>
        <SlidersHorizontal size={19} />
      </button>
    </div>
    {selectedUniversity === 'wits' && <div ref={campusControlRef} className={`wits-campus-control${campusMenuOpen ? ' is-open' : ''}`}>
      <button ref={campusToggleRef} className="map-float-button wits-campus-toggle" type="button" onClick={() => setCampusMenuOpen(open => !open)}
        title="Wits campuses" aria-label="Explore Wits campuses" aria-expanded={campusMenuOpen} aria-controls="wits-campus-menu"><GraduationCap size={20} /></button>
      <div id="wits-campus-menu" className="wits-campus-menu" role="group" aria-label="Wits campuses" aria-hidden={!campusMenuOpen} inert={!campusMenuOpen}>
        <span className="wits-campus-caption">Wits campuses</span>
        {[{ id: 'all', name: 'All campuses' }, ...WITS_CAMPUSES].map(campus => <button key={campus.id} type="button"
          aria-label={campus.id === 'all' ? 'Show all Wits campuses' : `Show ${campus.name}`}
          aria-pressed={campusFocus?.id === campus.id}
          onClick={() => { showCampus(campus.id); setCampusMenuOpen(false); campusToggleRef.current?.focus(); }}>
          <span>{campus.name}</span>{campusFocus?.id === campus.id && <Check size={14} />}
        </button>)}
      </div>
    </div>}
    {pendingBounds && <button type="button" className="map-area-action" onClick={() => { location.browseAnywhere(); setMapBounds(pendingBounds); setPendingBounds(null); }}>Search this area</button>}
    {mapBounds && <button type="button" className="map-area-clear" onClick={() => { setMapBounds(null); setPendingBounds(null); }}>Clear map area</button>}
    {locationMessage && <p className="map-location-toast" role="status">{locationMessage}</p>}

    <div id="research-map-carousel" className={`map-card-rail${railHidden ? ' is-hidden' : ''}`} ref={railRef} onScroll={onRailScroll} onScrollEnd={onRailScrollEnd}
      onTouchStart={trackRailTouch} onTouchEnd={trackRailTouch} onTouchCancel={trackRailTouch}
      onPointerDown={onRailInteract} onWheel={onRailInteract} onKeyDown={onRailInteract}
      aria-label="Researched accommodation listings" aria-hidden={railHidden} inert={railHidden} tabIndex={railHidden ? -1 : 0}>
      {carouselResults.length === 0 ? <div className="map-rail-empty"><b>No researched places match.</b><span>Clear the map area or change the search filters.</span></div> : carouselEntries.map(({ item, copy }, index) => {
        const image = researchImages(item.id)[0];
        const price = researchPriceSummary(item.advertisedPrice);
        const offerings = parseOfferings(item);
        const reviews = getPropertyReviews(item.id, item.name, item.locality);
        const nearUnis = getPropertyUniversities(item);
        const isCompared = compared.ids.includes(item.id);
        const isSaved = saved.ids.includes(item.id);
        const match = matchResearchProperty(item, criteria);
        const isSelected = selectedId === item.id;

        return (
          <article
            key={`${copy}-${item.id}`}
            data-property-id={item.id}
            data-loop-copy={copy}
            data-loop-primary={copy === middleCopy}
            data-loop-anchor={copy === middleCopy && index % carouselResults.length === 0}
            className={`map-rail-card airbnb-card${isSelected ? ' is-selected' : ''}`}
          >
            <button id={copy === middleCopy ? `research-map-${item.id}` : undefined} type="button" className="property-card-open" aria-label={`Preview ${item.name}`} onClick={() => openDetail(item.id)} />
            <div className="airbnb-card-media">
              <img
                src={image}
                onError={event => { event.currentTarget.src = researchFallbackImage; }}
                alt={item.name}
                loading="lazy"
              />
              {match.score !== null && (
                <span className="airbnb-card-match" title={`${match.matched} of ${match.total} selected criteria supported`}>
                  ✦ {match.score}% fit
                </span>
              )}
              <button
                type="button"
                className={`airbnb-card-plus ${isCompared ? 'is-active' : ''}`}
                onClick={e => {
                  e.stopPropagation();
                  compared.toggle(item.id);
                }}
                disabled={!isCompared && compared.ids.length >= 3}
                title={isCompared ? `Remove ${item.name} from comparison` : compared.ids.length >= 3 ? 'Max 3 places' : `Compare ${item.name}`}
                aria-label={isCompared ? `Remove ${item.name} from comparison` : `Compare ${item.name}`}
              >
                {isCompared ? <Check size={16} strokeWidth={2.5} /> : <Plus size={16} strokeWidth={2.2} />}
              </button>
              <button
                type="button"
                className={`airbnb-card-heart ${isSaved ? 'is-saved' : ''}`}
                onClick={e => {
                  e.stopPropagation();
                  saved.toggle(item.id);
                }}
                title={isSaved ? 'Saved to wishlist' : 'Save to wishlist'}
                aria-label={isSaved ? `Unsave ${item.name}` : `Save ${item.name}`}
              >
                <Heart size={18} fill={isSaved ? '#ef4444' : 'none'} strokeWidth={2} />
              </button>
            </div>

            <div className="airbnb-card-body">
              <div className="airbnb-card-header">
                <div className="airbnb-card-name" title={item.name}>{item.name}</div>
                <div className="airbnb-card-rating">
                  <Star size={12} fill="currentColor" stroke="none" />
                  <span>{reviews.ratingFormatted}</span>
                </div>
              </div>

              <div className="airbnb-card-sub">
                <MapPin size={11} />
                <span>{offerings.localityShort} · {offerings.campusDistance}</span>
              </div>
              {nearby && <div className="residence-distance">{residenceDistanceLabel(item, userPosition)}</div>}

              <div className="airbnb-card-tags">
                {nearUnis.length > 0 && (
                  <span
                    className="airbnb-card-tag airbnb-card-tag--uni"
                    title={`Near ${nearUnis.map(u => u.fullName).join(', ')}`}
                  >
                    <GraduationCap size={10} strokeWidth={2.4} /> Near {nearUnis.map(u => u.shortName).join(' & ')}
                  </span>
                )}
                {offerings.roomTypes.slice(0, 2).map(r => (
                  <span key={r} className="airbnb-card-tag">{r}</span>
                ))}
                {offerings.isNsfasClaimed && (
                  <span className="airbnb-card-tag" style={{ background: '#ecfdf5', color: '#047857' }}>NSFAS</span>
                )}
              </div>

              <div className="airbnb-card-price-row">
                <span className="airbnb-card-price">{price?.label ?? 'Ask for rates'}</span>
                {price && <span className="airbnb-card-period">/ month</span>}
              </div>
              <PropertySocialLinks item={item} />
            </div>
          </article>
        );
      })}
    </div>

    {detailId && (() => {
      const detailItem = records.find(item => item.id === detailId);
      return detailItem ? <MapPropertySheet key={detailId} item={detailItem} match={matchResearchProperty(detailItem, criteria)} saved={saved} compared={compared} onExited={() => {
        setDetailId(null);
        window.requestAnimationFrame(() => document.getElementById(`research-map-${detailId}`)?.focus({ preventScroll: true }));
      }} /> : null;
    })()}

    {createPortal(<>
      <div className={`map-search-drawer-backdrop${drawerOpen ? ' is-open' : ''}`} onClick={() => setDrawerOpen(false)} aria-hidden="true" />
      <aside ref={drawerRef} className={`map-search-drawer research-map-drawer${drawerOpen ? ' is-open' : ''}`} role="dialog" aria-modal={drawerOpen} aria-label="Search researched accommodation" aria-hidden={!drawerOpen}>
        <div className="map-drawer-heading"><div><span>FIND YOUR PLACE</span><h2>Search accommodation</h2></div><button type="button" ref={closeRef} onClick={() => setDrawerOpen(false)} aria-label="Close search"><X size={22} /></button></div>
        <div className="map-drawer-fields">
          {/* Location Preference */}
          <div className="map-drawer-section-title">
            <MapPin size={14} />
            <span>Location Preference</span>
          </div>
          <NearbySearchControls location={location} onNearby={useMyLocation} onAnywhere={() => {
            location.browseAnywhere(); setSelectedUniversity('all'); setArea(''); setRegion(''); setMapBounds(null); setPendingBounds(null);
          }} />

          <label>Nearby University
            <CustomSelect
              value={selectedUniversity}
              onChange={(val) => {
                setSelectedUniversity(val);
                location.browseAnywhere();
                setArea(''); setRegion('');
                setMapBounds(null);
                setPendingBounds(null);
              }}
              options={[
                { value: 'all', label: 'All Universities' },
                ...UNIVERSITIES.map(u => ({ value: u.id, label: u.fullName }))
              ]}
              ariaLabel="Nearby University"
            />
          </label>

          <label>Region or area
            <CustomSelect
              value={area ? `area:${area}` : region ? `region:${region}` : ''}
              onChange={(val) => {
                setArea(val.startsWith('area:') ? val.slice(5) : '');
                setRegion(val.startsWith('region:') ? val.slice(7) : '');
                location.browseAnywhere();
                setSelectedUniversity('all');
                setMapBounds(null);
                setPendingBounds(null);
              }}
              options={[{ value: '', label: 'All regions and areas' }, ...regions.map(item => ({ value: `region:${item}`, label: `Region · ${item.replace(/\s*\(.*/, '')}` })), ...allAreas.map(item => ({ value: `area:${item}`, label: `Area · ${item}` }))]}
              ariaLabel="Region or area"
            />
          </label>

          {nearby && (
            <label>Within
              <CustomSelect
                value={String(radiusKm)}
                onChange={(val) => setRadiusKm(Number(val))}
                options={[{ value: '0', label: 'Any distance · closest first' }, ...[1, 3, 5, 10, 20].map(value => ({ value: String(value), label: `${value} km` }))]}
                ariaLabel="Within radius"
              />
            </label>
          )}

          {/* Price Preference */}
          <div className="map-drawer-section-title" style={{ marginTop: '8px' }}>
            <Banknote size={14} />
            <span>Price Preference</span>
          </div>

          <label>Max rent budget: <b>{maxRent >= 12000 ? 'Any budget' : `R${maxRent.toLocaleString('en-ZA')} / mo`}</b>
            <input
              type="range"
              min="2500"
              max="12000"
              step="250"
              value={maxRent}
              onChange={event => setMaxRent(Number(event.target.value))}
            />
          </label>

          <div className="map-drawer-pills">
            <button
              type="button"
              className={`map-drawer-pill ${maxRent >= 12000 ? 'is-active' : ''}`}
              onClick={() => setMaxRent(12000)}
            >
              Any
            </button>
            <button
              type="button"
              className={`map-drawer-pill ${maxRent === 5000 ? 'is-active' : ''}`}
              onClick={() => setMaxRent(5000)}
            >
              &lt; R5k
            </button>
            <button
              type="button"
              className={`map-drawer-pill ${maxRent === 6500 ? 'is-active' : ''}`}
              onClick={() => setMaxRent(6500)}
            >
              &lt; R6.5k
            </button>
            <button
              type="button"
              className={`map-drawer-pill ${maxRent === 8000 ? 'is-active' : ''}`}
              onClick={() => setMaxRent(8000)}
            >
              &lt; R8k
            </button>
          </div>

          <div className="map-drawer-section-title" style={{ marginTop: '12px' }}>
            <BedDouble size={14} />
            <span>Room Type</span>
          </div>
          <p className="map-room-type-hint">Choose one or more. A place appears if it offers any selected type.</p>
          <div className="map-room-type-options" role="group" aria-label="Filter by room type">
            {ROOM_TYPE_OPTIONS.map(option => {
              const Icon = option.id === 'sharing' ? Users : BedDouble;
              const selected = selectedRoomTypes.includes(option.id);
              return (
                <button key={option.id} type="button" className={`map-room-type-option ${selected ? 'is-active' : ''}`} onClick={() => toggleRoomType(option.id)} aria-pressed={selected}>
                  <Icon size={18} />
                  <span>
                    <b>{option.label}</b>
                    <small>{option.description}</small>
                  </span>
                  {selected && <Check size={15} className="check-icon" />}
                </button>
              );
            })}
          </div>
          {selectedRoomTypes.length > 0 && <button type="button" className="map-room-type-clear" onClick={() => updateRoomTypes([])}>Any room type</button>}

          {/* Living Preferences (Multi-Select) */}
          <div className="map-drawer-section-title" style={{ marginTop: '12px' }}>
            <Sparkles size={14} />
            <span>Living Preferences</span>
          </div>

          <div className="map-pref-grid">
            {MAP_PREFERENCES.map(p => {
              const Icon = p.icon;
              const isSelected = selectedPrefs.includes(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  className={`map-pref-pill ${isSelected ? 'is-active' : ''}`}
                  onClick={() => togglePref(p.id)}
                >
                  <Icon size={14} />
                  <span>{p.label}</span>
                  {isSelected && <Check size={12} strokeWidth={2.5} />}
                </button>
              );
            })}
          </div>

        </div>
        <div className="map-drawer-actions">
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => {
              setSelectedUniversity('all');
              setArea('');
              setRegion('');
              setMaxRent(12000);
              setSelectedPrefs([]);
              updateRoomTypes([]);
              location.browseAnywhere();
              setMapBounds(null);
              setPendingBounds(null);
            }}
          >
            Reset
          </button>
          <button type="button" className="btn btn--green" onClick={() => setDrawerOpen(false)}>
            Show {results.length} places
          </button>
        </div>
      </aside>
    </>, document.body)}
  </div>;
}
