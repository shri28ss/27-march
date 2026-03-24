import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import SearchBar from '../../components/SearchBar/SearchBar';
import TurfCard from '../../components/TurfCard/TurfCard';
import { getFeaturedTurfs, getCities } from '../../services/turfService';
import { SPORT_TYPES } from '../../utils/constants';
import styles from './Home.module.css';

function Home() {
  const [featured, setFeatured] = useState([]);
  const [cities, setCities] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    const load = async () => {
      try {
        const [turfRes, cityRes] = await Promise.all([getFeaturedTurfs(), getCities()]);
        setFeatured(turfRes.data.turfs || []);
        setCities(cityRes.data.cities || []);
      } catch (err) {
        console.error('Failed to load homepage data:', err);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  return (
    <div className={styles.home}>
      {/* Hero */}
      <section className={styles.hero}>
        <div className={styles.heroContent}>
          <h1 className={styles.heroTitle}>
            Book Your <span className={styles.highlight}>Perfect Turf</span>
          </h1>
          <p className={styles.heroSub}>
            Discover and book premium sports venues near you – cricket, football, badminton, tennis & more.
          </p>
          <SearchBar />
          <button className={styles.nearbyBtn} onClick={() => navigate('/search?nearby=true')}>
            📍 Search Nearby Place
          </button>
        </div>
        <div className={styles.heroGlow} />
      </section>

      {/* Sports Categories */}
      <section className={styles.section}>
        <div className="container">
          <h2 className={styles.sectionTitle}>Browse by Sport</h2>
          <div className={styles.sportGrid}>
            {SPORT_TYPES.map((sport) => (
              <Link key={sport.value} to={`/search?sport=${sport.value}`} className={styles.sportCard}>
                <span className={styles.sportIcon}>{sport.icon}</span>
                <span className={styles.sportName}>{sport.label}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Featured Turfs */}
      <section className={styles.section}>
        <div className="container">
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>Top Rated Turfs</h2>
            <Link to="/search" className={styles.viewAll}>View All →</Link>
          </div>
          {loading ? (
            <div className={styles.turfGrid}>
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className={`skeleton ${styles.skeletonCard}`} />
              ))}
            </div>
          ) : (
            <div className={styles.turfGrid}>
              {featured.map((turf) => (
                <TurfCard key={turf._id} turf={turf} />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Cities */}
      {cities.length > 0 && (
        <section className={styles.section}>
          <div className="container">
            <h2 className={styles.sectionTitle}>Popular Cities</h2>
            <div className={styles.cityGrid}>
              {cities.map((city) => (
                <Link key={city.name} to={`/search?city=${city.name}`} className={styles.cityCard}>
                  <span className={styles.cityName}>{city.name}</span>
                  <span className={styles.cityCount}>{city.count} turfs</span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Features */}
      <section className={styles.section}>
        <div className="container">
          <h2 className={styles.sectionTitle}>Why TurfBook?</h2>
          <div className={styles.featureGrid}>
            <div className={styles.feature}>
              <span className={styles.featureIcon}>🔍</span>
              <h3>Easy Search</h3>
              <p>Find turfs by city, sport, surface type, and amenities in seconds.</p>
            </div>
            <div className={styles.feature}>
              <span className={styles.featureIcon}>📅</span>
              <h3>Instant Booking</h3>
              <p>Check real-time slot availability and book your preferred time instantly.</p>
            </div>
            <div className={styles.feature}>
              <span className={styles.featureIcon}>🔒</span>
              <h3>Secure Payment</h3>
              <p>Pay safely with Razorpay. Your payment details are always protected.</p>
            </div>
            <div className={styles.feature}>
              <span className={styles.featureIcon}>⭐</span>
              <h3>Verified Reviews</h3>
              <p>Read honest reviews from players who actually booked and played.</p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

export default Home;
