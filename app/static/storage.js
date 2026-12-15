export class AttemptStorage {
    constructor() {
        this.attempts = new Map(); // Key: JSON.stringify([athleteId, sport]), Value: { athleteId, sport, timestamp, clips: [] }
    }

    /**
     * Store a new attempt for an athlete/sport combination
     * @param {Object} options
     * @param {string} options.athleteId - Unique athlete identifier
     * @param {string} options.sport - Sport name (e.g., 'football', 'basketball')
     * @param {Array} options.clips - Clip data array
     * @param {string} [options.token] - Review token
     */
    storeAttempt({ athleteId, sport, clips, token }) {
        const key = JSON.stringify([athleteId, sport]);

        const attemptData = {
            athleteId,
            sport,
            timestamp: new Date().toISOString(),
            clips: clips || [],
            token
        };

        // Initialize array if key doesn't exist, then push
        if (!this.attempts.has(key)) {
            this.attempts.set(key, []);
        }
        this.attempts.get(key).push(attemptData);

        return attemptData;
    }

    /**
     * Get all attempts for an athlete/sport
     * @param {string} athleteId - Unique athlete identifier
     * @param {string} sport - Sport name
     * @returns {Array} Array of attempt objects
     */
    getAttempts(athleteId, sport) {
        const key = JSON.stringify([athleteId, sport]);
        return this.attempts.get(key) || [];
    }

    /**
     * Get the latest attempt for an athlete/sport
     * @param {string} athleteId - Unique athlete identifier
     * @param {string} sport - Sport name
     * @returns {Object|null} Latest attempt data or null
     */
    getLatestAttempt(athleteId, sport) {
        const attempts = this.getAttempts(athleteId, sport);
        return attempts.length > 0 ? attempts[attempts.length - 1] : null;
    }

    /**
     * Get all stored athlete/sport combinations
     * @returns {Array} Array of {athleteId, sport} objects
     */
    getAllKeys() {
        const keys = [];
        this.attempts.forEach((_, key) => {
            const [athleteId, sport] = JSON.parse(key);
            keys.push({ athleteId, sport });
        });
        return keys;
    }

    /**
     * Remove an attempt by index
     * @param {string} athleteId - Unique athlete identifier
     * @param {string} sport - Sport name
     * @param {number} index - Index of attempt to remove
     * @returns {Object|null} Removed attempt or null if not found
     */
    removeAttempt(athleteId, sport, index) {
        const key = JSON.stringify([athleteId, sport]);
        const attempts = this.attempts.get(key);
        if (!attempts || !Number.isInteger(index) || index < 0 || index >= attempts.length) return null;

        const [removed] = attempts.splice(index, 1);
        if (!attempts.length) this.attempts.delete(key);
        return removed;
    }

    /**
     * Clear all attempts for an athlete/sport
     * @param {string} athleteId - Unique athlete identifier
     * @param {string} sport - Sport name
     */
    clearAttempts(athleteId, sport) {
        const key = JSON.stringify([athleteId, sport]);
        this.attempts.delete(key);
    }

    /**
     * Clear all stored attempts
     */
    clearAll() {
        this.attempts.clear();
    }
}