-- Run after labels.sql. Starter pack: 33 free & cheap places in Arlington and DC.
-- Safe to run twice: places already in spots (same name) are skipped.
insert into spots (name, category, neighborhood, address, lat, lon, why_viral, type, price)
select * from (values
  ('Gravelly Point Park', 'Park', 'Crystal City', 'Gravelly Point Park, Ward 6, Arlington', 38.867503, -77.039130, 'Planes roar in to land right over your head. Bring a blanket and snacks.', 'Do', 'Free'),
  ('Theodore Roosevelt Island', 'Park', 'Rosslyn', 'Theodore Roosevelt Island, Ward 2, Washington', 38.895410, -77.062202, 'Wooded island trails with skyline views, a 5-minute walk from Rosslyn.', 'Do', 'Free'),
  ('Marine Corps War Memorial', 'Landmark', 'Rosslyn', 'United States Marine Corps War Memorial, 1000, Marshall Drive', 38.890438, -77.069724, 'The Iwo Jima statue, with one of the best sunset views of DC.', 'See', 'Free'),
  ('Netherlands Carillon', 'Landmark', 'Rosslyn', 'Netherlands Carillon, Marshall Drive, Rosslyn', 38.888216, -77.069496, 'Bell tower with tulip gardens in spring and wide views across the river.', 'See', 'Free'),
  ('Arlington National Cemetery', 'Landmark', 'Arlington', 'Arlington National Cemetery, 1, Rosslyn', 38.878538, -77.069112, 'Changing of the guard at the Tomb of the Unknown Soldier.', 'See', 'Free'),
  ('Air Force Memorial', 'Landmark', 'Pentagon City', 'United States Air Force Memorial, Air Force Memorial Runway Paths, Arlington', 38.868679, -77.066697, 'Three soaring steel spires and a sweeping view of DC at night.', 'See', 'Free'),
  ('Pentagon Memorial', 'Landmark', 'Pentagon City', 'Pentagon Memorial, Pentagon Access Road, Arlington', 38.870325, -77.059337, 'Quiet, moving outdoor 9/11 memorial, lit up after dark.', 'See', 'Free'),
  ('Long Bridge Park', 'Park', 'Crystal City', 'Long Bridge Park, 475, Crystal City', 38.866751, -77.046682, 'Esplanade with skyline views, fields, and a big aquatic center next door.', 'Do', 'Free'),
  ('Crystal City Water Park', 'Park', 'Crystal City', 'Crystal City Water Park, Crystal City, Arlington', 38.858653, -77.048761, 'Fountains, food kiosks, and ping pong in a hidden courtyard.', 'Do', 'Free'),
  ('Gateway Park', 'Park', 'Rosslyn', 'Gateway Park, 1300, Rosslyn', 38.898701, -77.071560, 'Rosslyn''s lawn for summer movies, concerts, and lunch breaks.', 'Do', 'Free'),
  ('Potomac Overlook Regional Park', 'Park', 'North Arlington', 'Potomac Overlook Regional Park, 2845, Courthouse', 38.913292, -77.107868, 'Forest trails and a nature center minutes from the city.', 'Do', 'Free'),
  ('Lubber Run Park', 'Park', 'Bluemont', 'Lubber Run Park, Bluemont, Ballston', 38.870445, -77.117101, 'Stream trail plus free summer concerts at the amphitheater.', 'Do', 'Free'),
  ('Bluemont Park', 'Park', 'Bluemont', 'Bluemont Park, Ballston, Arlington', 38.870868, -77.132127, 'Disc golf, trails, and the W&OD bike path running through.', 'Do', 'Free'),
  ('Arlington Central Library', 'Library', 'Virginia Square', 'Central Library, 1015, North Quincy Street', 38.883787, -77.107184, 'Free study space, events, and a garden next to it.', 'Do', 'Free'),
  ('MoCA Arlington', 'Gallery', 'Virginia Square', 'Museum of Contemporary Art Arlington, 3550, Wilson Boulevard', 38.881688, -77.102090, 'Free contemporary art shows in a historic schoolhouse (formerly Arlington Arts Center).', 'See', 'Free'),
  ('Arlington Farmers Market', 'Market', 'Courthouse', 'Hyatt Place Arlington / Courthouse Plaza, 2401, Wilson Boulevard', 38.891040, -77.087620, 'Saturday morning market: fresh bread, fruit, and coffee.', 'Eat', '$'),
  ('Arlington Cinema & Drafthouse', 'Theater', 'Columbia Pike', 'Arlington Cinema and Drafthouse, 2903, Columbia Pike', 38.862735, -77.087328, 'Cheap movies with food and drinks brought to your seat.', 'Do', '$'),
  ('Signature Theatre', 'Theater', 'Shirlington', 'Signature Theatre, 4200, Campbell Avenue', 38.840611, -77.090464, 'Tony-winning musicals in Shirlington.', 'Do', '$$'),
  ('National Museum of Natural History', 'Museum', 'National Mall', 'National Museum of Natural History, 1000, Madison Drive Northwest', 38.891245, -77.025970, 'Dinosaurs, the Hope Diamond, and a giant whale. Always free.', 'See', 'Free'),
  ('National Air and Space Museum', 'Museum', 'National Mall', 'National Air and Space Museum, 655, Jefferson Drive Southwest', 38.888135, -77.019815, 'Real spacecraft and planes. Free, timed passes.', 'See', 'Free'),
  ('National Gallery of Art', 'Museum', 'National Mall', 'National Gallery of Art, Madison Drive Northwest, Ward 2', 38.891312, -77.019904, 'World-class art plus the sculpture garden. Free.', 'See', 'Free'),
  ('National Museum of African American History and Culture', 'Museum', 'National Mall', 'National Museum of African American History and Culture, 1400, Constitution Avenue Northwest', 38.891067, -77.032704, 'One of the most powerful museums in the country. Free, timed passes.', 'See', 'Free'),
  ('Smithsonian American Art Museum', 'Museum', 'Penn Quarter', 'Smithsonian American Art Museum, 9th Street Northwest, Penn Quarter', 38.897866, -77.023590, 'Art plus a glass-roofed courtyard that''s a perfect free study spot.', 'See', 'Free'),
  ('Hirshhorn Museum', 'Museum', 'National Mall', 'Hirshhorn Museum, Jefferson Drive Southwest, Ward 2', 38.888165, -77.023257, 'Modern art in a giant circle building. Very photogenic.', 'See', 'Free'),
  ('United States Botanic Garden', 'Garden', 'National Mall', 'United States Botanic Garden, 245, Ward 6', 38.888340, -77.013218, 'Jungle greenhouse with orchids and a rooftop-high walkway.', 'See', 'Free'),
  ('Library of Congress', 'Landmark', 'Capitol Hill', 'Library of Congress, Thomas Jefferson Building, 10', 38.888674, -77.004636, 'The most beautiful reading room in DC. Free tours.', 'See', 'Free'),
  ('Lincoln Memorial', 'Landmark', 'National Mall', 'Lincoln Memorial, Ward 2, Washington', 38.889265, -77.050211, 'Classic at sunrise or late at night when it''s quiet.', 'See', 'Free'),
  ('Kennedy Center', 'Theater', 'Foggy Bottom', 'John F. Kennedy Center for the Performing Arts, 2700, F Street Northwest', 38.895736, -77.055759, 'Free Millennium Stage shows most evenings, plus a terrace with river views.', 'Do', 'Free'),
  ('Planet Word', 'Museum', 'Downtown DC', 'Planet Word, 925, 13th Street Northwest', 38.902228, -77.029302, 'Interactive museum about language. Karaoke room included.', 'Do', 'Free'),
  ('Georgetown Waterfront Park', 'Park', 'Georgetown', 'Georgetown Waterfront Park, Georgetown, Ward 2', 38.902735, -77.064932, 'River walk, fountains, and kayaks gliding past at sunset.', 'Do', 'Free'),
  ('The Wharf', 'Waterfront', 'Southwest DC', 'Shop Made in DC, 10, District Square Southwest', 38.880281, -77.025249, 'Waterfront promenade with fire pits, music, and free events.', 'Do', 'Free'),
  ('Eastern Market', 'Market', 'Capitol Hill', 'Eastern Market, 225, 7th Street Southeast', 38.886587, -76.996470, 'Weekend flea market, local art, and famous blueberry pancakes.', 'Shop', '$'),
  ('U.S. National Arboretum', 'Garden', 'Northeast DC', 'U.S. National Arboretum, Arboretum, Ward 5', 38.911400, -76.965893, 'The old Capitol columns standing in a field. Peak spring photo spot.', 'Do', 'Free')
) as v(name, category, neighborhood, address, lat, lon, why_viral, type, price)
where not exists (select 1 from spots s where s.name = v.name);
