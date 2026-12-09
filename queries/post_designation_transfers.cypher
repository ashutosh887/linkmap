MATCH (owner)-[listing:UK_LISTED_AS]->(designation:UKDesignated)
WHERE designation.designated_on IS NOT NULL AND designation.designated_on <> ''
MATCH (owner)-[stake:OWNED]->(target:Company)
WITH owner, listing, designation, stake, target, date(designation.designated_on) AS designated,
     duration.inDays(date(designation.designated_on), date(stake.ceased_on)).days AS ceased_after
WHERE ceased_after >= 0 AND ceased_after <= $window
OPTIONAL MATCH (successor)-[taken:OWNS|OWNED]->(target)
WHERE successor <> owner
  AND taken.notified_on >= designation.designated_on
  AND date(taken.notified_on) <= designated + duration({days: $window})
WITH owner, listing, designation, stake, target, ceased_after,
     collect(CASE WHEN taken IS NULL THEN NULL ELSE {
       id: coalesce(successor.key, successor.number),
       name: coalesce(successor.name, successor.number),
       status: CASE WHEN type(taken) = 'OWNS' THEN 'current' ELSE 'ceased ' + taken.ceased_on END,
       shares_lo: taken.shares_lo, shares_hi: taken.shares_hi, notified_on: taken.notified_on,
       notified_after_days: duration.inDays(date(designation.designated_on), date(taken.notified_on)).days,
       upstream: [(up)-[:OWNS]->(successor) | coalesce(up.name, up.number)]
     } END) AS successors
RETURN coalesce(owner.key, owner.number) AS owner_id,
       coalesce(owner.name, owner.number) AS owner_name,
       labels(owner)[0] AS owner_kind,
       designation.name AS designation, designation.designated_on AS designated_on,
       CASE WHEN coalesce(listing.exact_id, false) THEN 'registration-number match'
            WHEN listing.candidates = 1 AND (NOT listing.alias_only OR listing.match_strength = 'dob_match') AND NOT coalesce(listing.name_lead, false) AND size(split(listing.normalised_name, ' ')) >= 2 THEN 'unique name match'
            ELSE 'weak name match' END AS strength,
       target.number AS target_number, target.name AS target_name,
       stake.shares_lo AS shares_lo, stake.shares_hi AS shares_hi,
       stake.notified_on AS notified_on, stake.ceased_on AS ceased_on,
       ceased_after AS ceased_after_days, successors
ORDER BY ceased_after_days, target_number, owner_id
