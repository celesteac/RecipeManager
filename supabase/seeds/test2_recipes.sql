-- Sample recipes for User Test 2 (test2@email.com), so there is something
-- to see on their profile when a friend opens it.
--   6 shared with friends, 1 public, 1 private (a friend should NOT see it).
--   Each has ingredients and default tags; 3 are favorites.
-- Run once in the Supabase SQL editor. Running it again skips recipes
-- Test 2 already has with the same title.

do $$
declare
  uid uuid := (select id from auth.users where email = 'test2@email.com');
  r   record;
  rid uuid;
begin
  if uid is null then
    raise exception 'No user with email test2@email.com';
  end if;

  for r in
    select * from (values
      ('Shakshuka', 'Eggs poached in a spiced tomato and pepper sauce.', 'friends', 10, 25, '4',
       E'1. Soften onion and pepper in olive oil.\n2. Add garlic, cumin and paprika, then the tomatoes. Simmer 10 min.\n3. Make wells, crack in the eggs, cover and cook until just set.\n4. Top with feta and parsley.',
       true, array['Breakfast','Dinner'],
       '[{"quantity":2,"unit":"tbsp","name":"olive oil"},{"quantity":1,"name":"onion","note":"diced"},{"quantity":1,"name":"red bell pepper","note":"diced"},{"quantity":3,"unit":"cloves","name":"garlic"},{"quantity":1,"unit":"tsp","name":"cumin"},{"quantity":1,"unit":"tsp","name":"smoked paprika"},{"quantity":28,"unit":"oz","name":"crushed tomatoes"},{"quantity":6,"name":"eggs"},{"section":"To serve","quantity":0.25,"unit":"cup","name":"feta","note":"crumbled"},{"section":"To serve","name":"parsley"}]'),
      ('Overnight Oats', 'Make-ahead oats with chia and berries.', 'friends', 5, 0, '1',
       E'1. Stir oats, chia, milk, yogurt and maple syrup in a jar.\n2. Refrigerate overnight.\n3. Top with berries in the morning.',
       false, array['Breakfast','Meal Prep'],
       '[{"quantity":0.5,"unit":"cup","name":"rolled oats"},{"quantity":1,"unit":"tbsp","name":"chia seeds"},{"quantity":0.5,"unit":"cup","name":"milk"},{"quantity":0.25,"unit":"cup","name":"Greek yogurt"},{"quantity":1,"unit":"tsp","name":"maple syrup"},{"quantity":0.5,"unit":"cup","name":"mixed berries"}]'),
      ('Thai Peanut Noodles', 'Cold noodles in a peanut lime sauce with crunchy veg.', 'friends', 15, 10, '4',
       E'1. Cook noodles, rinse in cold water.\n2. Whisk the sauce ingredients.\n3. Toss noodles with sauce, cabbage, carrot and cucumber.\n4. Top with peanuts and cilantro.',
       true, array['Lunch','Meal Prep'],
       '[{"quantity":8,"unit":"oz","name":"rice noodles"},{"quantity":2,"unit":"cups","name":"red cabbage","note":"shredded"},{"quantity":1,"name":"carrot","note":"julienned"},{"quantity":1,"name":"cucumber","note":"sliced"},{"section":"Sauce","quantity":0.33,"unit":"cup","name":"peanut butter"},{"section":"Sauce","quantity":3,"unit":"tbsp","name":"soy sauce"},{"section":"Sauce","quantity":2,"unit":"tbsp","name":"lime juice"},{"section":"Sauce","quantity":1,"unit":"tbsp","name":"honey"},{"section":"Sauce","quantity":1,"unit":"tsp","name":"sriracha"},{"section":"To serve","quantity":0.25,"unit":"cup","name":"peanuts","note":"chopped"},{"section":"To serve","name":"cilantro"}]'),
      ('Lemon Herb Chicken', 'Juicy roasted chicken thighs with lemon, garlic and herbs.', 'friends', 10, 35, '4',
       E'1. Mix oil, lemon zest and juice, garlic and herbs.\n2. Coat the chicken and marinate 15 min.\n3. Roast at 425F for 30 to 35 min.',
       false, array['Dinner'],
       '[{"quantity":2,"unit":"lb","name":"chicken thighs","note":"bone-in"},{"quantity":3,"unit":"tbsp","name":"olive oil"},{"quantity":1,"name":"lemon","note":"zest and juice"},{"quantity":4,"unit":"cloves","name":"garlic","note":"minced"},{"quantity":1,"unit":"tbsp","name":"fresh rosemary"},{"quantity":1,"unit":"tsp","name":"dried oregano"},{"quantity":1,"unit":"tsp","name":"salt"}]'),
      ('Black Bean Quesadillas', 'Crispy tortillas with beans, corn and melty cheese.', 'friends', 10, 10, '2',
       E'1. Mash half the beans and mix with the rest, corn and spices.\n2. Spread on tortillas, add cheese, fold.\n3. Cook in a dry pan until golden on both sides.',
       false, array['Lunch','Dinner'],
       '[{"quantity":15,"unit":"oz","name":"black beans","note":"drained"},{"quantity":0.5,"unit":"cup","name":"corn"},{"quantity":1,"unit":"tsp","name":"chili powder"},{"quantity":4,"name":"flour tortillas"},{"quantity":1.5,"unit":"cups","name":"Monterey Jack","note":"shredded"}]'),
      ('Trail Mix Cookies', 'Oat cookies loaded with nuts, raisins and chocolate.', 'friends', 15, 12, '24 cookies',
       E'1. Cream butter and brown sugar, beat in egg and vanilla.\n2. Mix in flour, oats, baking soda and salt.\n3. Fold in the trail mix.\n4. Bake at 350F for 11 to 12 min.',
       true, array['Dessert','Snack'],
       '[{"quantity":0.5,"unit":"cup","name":"butter","note":"softened"},{"quantity":0.75,"unit":"cup","name":"brown sugar"},{"quantity":1,"name":"egg"},{"quantity":1,"unit":"tsp","name":"vanilla"},{"quantity":1,"unit":"cup","name":"flour"},{"quantity":1,"unit":"cup","name":"rolled oats"},{"quantity":0.5,"unit":"tsp","name":"baking soda"},{"quantity":1.5,"unit":"cups","name":"trail mix"}]'),
      ('Hummus', 'Smooth classic hummus.', 'public', 10, 0, '6',
       E'1. Blend tahini and lemon juice until fluffy.\n2. Add garlic, chickpeas and salt; blend.\n3. Stream in ice water until smooth.',
       false, array['Snack'],
       '[{"quantity":15,"unit":"oz","name":"chickpeas","note":"drained"},{"quantity":0.25,"unit":"cup","name":"tahini"},{"quantity":3,"unit":"tbsp","name":"lemon juice"},{"quantity":1,"unit":"clove","name":"garlic"},{"quantity":0.5,"unit":"tsp","name":"salt"},{"quantity":3,"unit":"tbsp","name":"ice water"}]'),
      ('Grandma''s Secret Chili', 'Only for me. Friends should not see this one.', 'private', 20, 120, '8',
       E'1. Brown the beef.\n2. Add everything else.\n3. Simmer 2 hours.',
       false, array['Dinner'],
       '[{"quantity":2,"unit":"lb","name":"ground beef"},{"quantity":2,"unit":"cans","name":"kidney beans"},{"quantity":28,"unit":"oz","name":"diced tomatoes"},{"quantity":3,"unit":"tbsp","name":"chili powder"}]')
    ) as v(title, description, visibility, prep, cook, servings, instructions, fav, tag_names, ingredients)
  loop
    if exists (select 1 from public.recipes where owner_id = uid and title = r.title) then
      continue;
    end if;

    rid := gen_random_uuid();
    insert into public.recipes (id, owner_id, title, description, visibility,
      prep_minutes, cook_minutes, total_minutes, servings, instructions)
    values (rid, uid, r.title, r.description, r.visibility,
      r.prep, r.cook, r.prep + r.cook, r.servings, r.instructions);
    -- recipes_after_insert made Test 2's recipe_metadata row.

    update public.recipe_metadata set is_favorite = r.fav
    where user_id = uid and recipe_id = rid;

    insert into public.recipe_ingredients (recipe_id, position, section, quantity, unit, name, note)
    select rid, (i.ord - 1)::int, i.item ->> 'section', (i.item ->> 'quantity')::numeric,
           i.item ->> 'unit', i.item ->> 'name', i.item ->> 'note'
    from jsonb_array_elements(r.ingredients::jsonb) with ordinality as i(item, ord);

    insert into public.recipe_tags (user_id, recipe_id, tag_id)
    select uid, rid, t.id from public.tags t
    where t.owner_id is null and t.name = any (r.tag_names);
  end loop;
end $$;

-- Check: Test 2's recipes
select r.title, r.visibility, m.is_favorite,
       (select count(*) from public.recipe_ingredients i where i.recipe_id = r.id) as ingredients
from public.recipes r
join auth.users u on u.id = r.owner_id and u.email = 'test2@email.com'
left join public.recipe_metadata m on m.recipe_id = r.id and m.user_id = r.owner_id
order by r.created_at;
