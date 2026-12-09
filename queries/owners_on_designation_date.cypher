MATCH (target:Company {number: $number})
MATCH (target)<-[:OWNS|OWNED*0..6]-(party)
WITH DISTINCT target, party
MATCH (party)-[listing:UK_LISTED_AS]->(designation:UKDesignated)
WHERE designation.designated_on IS NOT NULL AND designation.designated_on <> ''
OPTIONAL MATCH (owner)-[stake:OWNS|OWNED]->(target)
WHERE (stake.notified_on IS NULL OR stake.notified_on = '' OR stake.notified_on <= designation.designated_on)
  AND (type(stake) = 'OWNS' OR stake.ceased_on > designation.designated_on)
WITH party, designation, listing,
     collect(CASE WHEN owner IS NULL THEN NULL ELSE {
       name: coalesce(owner.name, owner.number), kind: labels(owner)[0],
       shares_lo: stake.shares_lo, shares_hi: stake.shares_hi,
       notified_on: stake.notified_on, ceased_on: stake.ceased_on
     } END) AS owners
RETURN coalesce(party.name, party.number) AS designated_party,
       designation.name AS designation, designation.designated_on AS designated_on,
       CASE WHEN coalesce(listing.exact_id, false) THEN 'registration-number match'
            WHEN listing.candidates = 1 AND (NOT listing.alias_only OR listing.match_strength = 'dob_match') AND NOT coalesce(listing.name_lead, false) AND size(split(listing.normalised_name, ' ')) >= 2 THEN 'unique name match'
            ELSE 'weak name match' END AS strength,
       listing.match_strength AS match_strength,
       owners
ORDER BY designated_on, designated_party
